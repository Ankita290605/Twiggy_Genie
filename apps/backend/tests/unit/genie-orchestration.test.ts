import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamText } from 'ai';
import { parseEnv } from '../../src/config/env.js';
import { AppError } from '../../src/shared/errors/app-error.js';
import { GenieMcpSession } from '../../src/modules/genie/genie.mcp-client.js';
import { GenieService } from '../../src/modules/genie/genie.service.js';
import { initialConversationContext, type ConversationContext } from '../../src/modules/genie/genie.schemas.js';
import { MODEL_TOOL_NAMES } from '../../src/modules/genie/genie.tools.js';

vi.mock('ai', async (importOriginal) => ({ ...await importOriginal<typeof import('ai')>(), streamText: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

const userId = '4a616f8b-c515-4c73-ad27-0ca629a58436';
const conversationId = '38eac8aa-d105-47a4-a1c4-d760dce1bbcf';
const confirmationId = '8fe21b1b-c136-41f7-b118-6c3e0da619d4';
const orderId = '4ee3166d-019a-4d81-938b-6b36eff29673';
const address = '12 Barakhamba Road, Connaught Place, New Delhi';
const clone = <T>(value: T): T => structuredClone(value);

function harness() {
  let stored: ConversationContext = initialConversationContext();
  stored.destination = { city: 'Delhi', deliveryAddress: address };
  stored.constraints.maxBudget = 3500;
  let cartOpen = true;
  let previews = 0;
  let placements = 0;
  let challenges = 0;
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const conversations = {
    acquireUserLease: vi.fn(async () => 'lease'), releaseUserLease: vi.fn(async () => undefined),
    load: vi.fn(async () => ({ context: clone(stored), messages: [] })),
    saveContext: vi.fn(async (_userId: string, _conversationId: string, context: ConversationContext) => { stored = clone(context); }),
    addMessage: vi.fn(async () => undefined),
  };
  const call = vi.fn(async (name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
    calls.push({ name, args });
    if (name === 'view_cart') return { version: cartOpen ? 4 : 5, totalAmount: cartOpen ? '2448.00' : '0.00', items: cartOpen ? [{ dishId: 'D0001', name: 'Chole Bhature', quantity: 9, unitPrice: '272.00' }] : [] };
    if (name === 'preview_order') {
      previews++;
      return { confirmationId, expiresAt: new Date(Date.now() + 300000).toISOString(), cartVersion: 4, totalAmount: '2448.00', deliveryAddress: address, items: [{ dishId: 'D0001', name: 'Chole Bhature', quantity: 9, unitPrice: '272.00' }] };
    }
    if (name === 'place_order') {
      if (!args.extraApprovalToken) { challenges++; throw new AppError(409, 'EXTRA_CONFIRMATION_REQUIRED', 'Another approval is required.', { extraApprovalToken: 'server-issued-test-challenge' }); }
      placements++;
      cartOpen = false;
      return { order: { id: orderId } };
    }
    if (name === 'track_order' && placements) return { id: orderId };
    throw AppError.badRequest('Unexpected tool.', undefined, 'UNEXPECTED_TOOL');
  });
  vi.spyOn(GenieMcpSession, 'open').mockResolvedValue({ call, close: vi.fn(async () => undefined), definitions: Object.fromEntries(MODEL_TOOL_NAMES.map((name) => [name, {}])) } as unknown as GenieMcpSession);
  const profiles = { getProfileByUserId: vi.fn(async () => ({ diet: 'nonveg', allergens: [], city: 'Delhi', deliveryAddress: address, preferredSpiceLevel: null, preferredCuisines: [], dislikedIngredients: [], defaultBudget: null })) };
  const env = parseEnv({ ...process.env, GOOGLE_GENERATIVE_AI_API_KEY: 'test-only-key' });
  const service = new GenieService(env, conversations as never, profiles as never, {} as never);
  const texts: string[] = [];
  const events: Array<{ kind: string }> = [];
  const run = (message: string) => service.chat(userId, conversationId, 'test-bearer', message,
    { event: (event) => events.push(event), text: (value) => texts.push(value), merge: () => undefined }, new AbortController().signal);
  return { run, conversations, call, calls, texts, events, state: () => clone(stored), totals: () => ({ previews, placements, challenges, cartOpen }) };
}

async function approvals(h: ReturnType<typeof harness>) {
  expect(h.state().pending).toMatchObject({ confirmationId, totalAmount: '2448.00', deliveryAddress: address, cartVersion: 4 });
  await h.run('Yes, confirm my order.');
  expect(h.state().pending?.state).toBe('AWAITING_EXTRA_CONFIRMATION');
  expect(h.totals()).toMatchObject({ previews: 1, placements: 0, challenges: 1, cartOpen: true });
  await h.run('Yes, I approve the final total of ₹2448 for delivery to 12 Barakhamba Road, Connaught Place, New Delhi. Place my order.');
  expect(h.state().pending).toBeNull();
  expect(h.totals()).toMatchObject({ previews: 1, placements: 1, challenges: 1, cartOpen: false });
  expect(h.events.filter((event) => event.kind === 'destination_updated')).toHaveLength(0);
  await h.run('Yes, I approve the final total of ₹2448. Place my order.');
  expect(h.totals()).toMatchObject({ previews: 1, placements: 1 });
}

describe('serialized Genie request orchestration', () => {
  it('retains a deterministic preview and the server challenge across separate context reloads', async () => {
    const h = harness();
    await h.run('Show me the order preview.');
    expect(h.totals().previews).toBe(1);
    await approvals(h);
    expect(h.conversations.load).toHaveBeenCalledTimes(4);
    expect(streamText).not.toHaveBeenCalled();
  });

  it('retains a model-generated preview through the same approval lifecycle', async () => {
    const h = harness();
    vi.mocked(streamText).mockImplementation(((options: { tools: Record<string, { execute: (args: Record<string, unknown>, options: { toolCallId: string }) => Promise<unknown> }> }) => ({
      text: Promise.resolve().then(async () => { await options.tools.preview_order!.execute({}, { toolCallId: 'model-preview' }); return 'The preview is ready.'; }),
      toUIMessageStream: () => new ReadableStream(),
    })) as unknown as typeof streamText);
    await h.run('Can you check out this cart for me?');
    expect(streamText).toHaveBeenCalledOnce();
    expect(h.totals().previews).toBe(1);
    await approvals(h);
    expect(h.conversations.load).toHaveBeenCalledTimes(4);
  });
});
