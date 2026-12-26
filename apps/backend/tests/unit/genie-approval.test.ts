import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { AppError } from '../../src/shared/errors/app-error.js';
import { ConversationsService } from '../../src/modules/genie/conversations.service.js';
import { GenieMcpSession } from '../../src/modules/genie/genie.mcp-client.js';
import { GenieService } from '../../src/modules/genie/genie.service.js';
import { initialConversationContext, type ConversationContext } from '../../src/modules/genie/genie.schemas.js';
import type { GenieEvent } from '../../src/modules/genie/genie.types.js';
import type { ProfileService } from '../../src/modules/profile/profile.service.js';

const confirmationId = '8fe21b1b-c136-41f7-b118-6c3e0da619d4';
const orderId = '4ee3166d-019a-4d81-938b-6b36eff29673';
const userId = '4a616f8b-c515-4c73-ad27-0ca629a58436';
const conversationId = '38eac8aa-d105-47a4-a1c4-d760dce1bbcf';

function fixture(totalAmount = '500.00') {
  const context: ConversationContext = initialConversationContext();
  context.pending = { state: 'AWAITING_CONFIRMATION', confirmationId, expiresAt: new Date(Date.now() + 300000).toISOString(), cartVersion: 4, totalAmount, encryptedChallenge: null };
  const messages: Array<{ role: string; content: Record<string, unknown> }> = [];
  const conversations = {
    acquireUserLease: vi.fn(async () => 'lease'),
    releaseUserLease: vi.fn(async () => undefined),
    load: vi.fn(async () => ({ context, messages: [] })),
    saveContext: vi.fn(async () => undefined),
    addMessage: vi.fn(async (_userId: string, _conversationId: string, role: string, content: Record<string, unknown>) => { messages.push({ role, content }); }),
  };
  const call = vi.fn(async (name: string) => name === 'view_cart' ? { version: 4, totalAmount } : name === 'track_order' ? { id: orderId } : { order: { id: orderId } });
  const close = vi.fn(async () => undefined);
  vi.spyOn(GenieMcpSession, 'open').mockResolvedValue({ call, close } as unknown as GenieMcpSession);
  const env = parseEnv({ ...process.env, GOOGLE_GENERATIVE_AI_API_KEY: 'test-only-key', GENIE_MODEL: 'gemini-3.5-flash-lite' });
  const service = new GenieService(env, conversations as unknown as ConversationsService, {} as ProfileService, {} as never);
  const events: GenieEvent[] = [];
  const texts: string[] = [];
  const run = async (message: string, identity = userId) => service.chat(identity, conversationId, 'test-bearer', message, { event: (event) => events.push(event), text: (value) => texts.push(value), merge: () => undefined }, new AbortController().signal);
  return { context, conversations, call, close, events, texts, messages, run };
}

afterEach(() => vi.restoreAllMocks());

describe('server-controlled Genie approval', () => {
  it('does not place on ambiguous or negated consent', async () => {
    const h = fixture();
    await h.run('Yes, but later');
    await h.run("Don't order");
    expect(h.call).not.toHaveBeenCalledWith('place_order', expect.anything(), expect.anything());
    expect(h.context.pending).toBeNull();
    expect(h.close).toHaveBeenCalledTimes(2);
  });

  it('places a normal order only after a separate explicit approval', async () => {
    const h = fixture();
    await h.run('Yes, place my order.');
    expect(h.call).toHaveBeenCalledWith('place_order', { confirmationId, approval: 'PLACE_ORDER' }, expect.anything());
    expect(h.events).toContainEqual(expect.objectContaining({ kind: 'order_placed' }));
    expect(h.context.pending).toBeNull();
    expect(h.conversations.releaseUserLease).toHaveBeenCalledOnce();
    expect(h.messages.some((message) => message.role === 'tool')).toBe(true);
    expect(JSON.stringify(h.messages)).not.toContain('test-bearer');
  });

  it('requires two distinct human turns for a high-value order and encrypts the challenge', async () => {
    const h = fixture('2000.01');
    h.call.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
      if (name === 'view_cart') return { version: 4, totalAmount: '2000.01' };
      if (name === 'place_order' && !args?.extraApprovalToken) throw new AppError(409, 'EXTRA_CONFIRMATION_REQUIRED', 'Further approval required.', { extraApprovalToken: 'private-test-challenge' });
      return { order: { id: orderId } };
    });
    await h.run('Yes.');
    expect(h.context.pending?.state).toBe('AWAITING_EXTRA_CONFIRMATION');
    expect(JSON.stringify(h.context)).not.toContain('private-test-challenge');
    expect(h.events.some((event) => event.kind === 'order_placed')).toBe(false);
    await h.run('Yes.');
    expect(h.call).toHaveBeenCalledWith('place_order', expect.objectContaining({ extraApproval: 'CONFIRM_HIGH_VALUE', extraApprovalToken: 'private-test-challenge' }), expect.anything());
    expect(h.events.filter((event) => event.kind === 'order_placed')).toHaveLength(1);
    expect(h.context.pending).toBeNull();
  });

  it('rejects stale cart and expired previews before placement', async () => {
    const stale = fixture();
    stale.call.mockImplementation(async () => ({ version: 5, totalAmount: '500.00' }));
    await stale.run('Yes.');
    expect(stale.context.pending).toBeNull();
    expect(stale.call).not.toHaveBeenCalledWith('place_order', expect.anything(), expect.anything());
    vi.restoreAllMocks();
    const expired = fixture();
    expired.context.pending!.expiresAt = new Date(Date.now() - 1000).toISOString();
    await expired.run('Yes.');
    expect(expired.context.pending).toBeNull();
    expect(expired.call).not.toHaveBeenCalledWith('place_order', expect.anything(), expect.anything());
  });

  it('reconciles uncertain placement by confirmation ID without another placement call', async () => {
    const h = fixture();
    h.context.pending!.state = 'PLACING';
    await h.run('Yes.');
    expect(h.call).toHaveBeenCalledWith('track_order', { confirmationId }, expect.anything());
    expect(h.call).not.toHaveBeenCalledWith('place_order', expect.anything(), expect.anything());
    expect(h.context.pending).toBeNull();
  });
});
