import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { GenieDirectSession } from '../../src/modules/genie/genie.direct-session.js';
import { initialConversationContext } from '../../src/modules/genie/genie.schemas.js';
import { GenieService } from '../../src/modules/genie/genie.service.js';

afterEach(() => vi.restoreAllMocks());
function harness() {
  const context = initialConversationContext();
  const calls: string[] = [];
  const call = vi.spyOn(GenieDirectSession.prototype, 'call').mockImplementation(async (name) => {
    calls.push(name);
    if (name === 'get_menu') return { restaurant: { id: 'R001', name: 'Test restaurant' }, items: [{ id: 'D0001', restaurantId: 'R001', name: 'Test dish', available: true, price: '90.00', eta: { preparationMinutes: 10, travelMinutes: 10, estimatedDeliveryMinutes: 20 } }] };
    if (name === 'view_cart') return { restaurant: null, items: [], totalAmount: '0.00', eta: null };
    if (name === 'add_to_cart') return { restaurant: { id: 'R001' }, items: [{ dishId: 'D0001', quantity: 1 }], totalAmount: '90.00', eta: { estimatedDeliveryMinutes: 20 } };
    if (name === 'preview_order') return { confirmationId: '8fe21b1b-c136-41f7-b118-6c3e0da619d4', expiresAt: new Date(Date.now() + 300000).toISOString(), cartVersion: 1, totalAmount: '90.00' };
    return { items: [] };
  });
  const conversations = { acquireUserLease: vi.fn(async () => 'lease'), releaseUserLease: vi.fn(async () => undefined), load: vi.fn(async () => ({ context })), saveContext: vi.fn(async () => undefined) };
  const service = new GenieService(parseEnv(process.env), conversations as never, {} as never, {} as never);
  return { service, context, calls, conversations, call };
}
describe('guarded UI actions', () => {
  it('uses guarded commerce services and current menu/cart reads before add', async () => {
    const h = harness();
    h.context.constraints.diet = 'veg'; h.context.constraints.allergens = ['peanut']; h.context.constraints.maxBudget = 100;
    const result = await h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'add', dishId: 'D0001', quantity: 1, replaceCart: false });
    expect(h.calls).toEqual(['get_menu', 'view_cart', 'add_to_cart']);
    expect(result.events).toContainEqual(expect.objectContaining({ kind: 'cart_updated' }));
  });
  it('rejects budget violations before mutation and never places an order on preview', async () => {
    const h = harness(); h.context.constraints.maxBudget = 50;
    await expect(h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'add', dishId: 'D0001', quantity: 1, replaceCart: false })).rejects.toMatchObject({ code: 'BUDGET_EXCEEDED' });
    expect(h.calls).not.toContain('add_to_cart');
    const preview = await h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'preview' });
    expect(preview.events).toContainEqual(expect.objectContaining({ kind: 'confirmation_required' }));
    expect(h.calls).not.toContain('place_order');
    expect(h.context.pending?.state).toBe('AWAITING_CONFIRMATION');
    await h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'cancel_checkout' });
    expect(h.context.pending).toBeNull();
  });
  it('blocks UI cart changes while approval is pending and clears approval before editing', async () => {
    const h = harness();
    await h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'preview' });
    await expect(h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'add', dishId: 'D0001', quantity: 1, replaceCart: false })).rejects.toMatchObject({ code: 'CHECKOUT_PENDING' });
    expect(h.calls).not.toContain('add_to_cart');
    await h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'cancel_checkout' });
    expect(h.context.pending).toBeNull();
    await h.service.action('user-1', 'conversation-1', 'private-bearer', { type: 'add', dishId: 'D0001', quantity: 1, replaceCart: false });
    expect(h.calls).toContain('add_to_cart');
  });
  it('never calls commerce when the authenticated user does not own the conversation', async () => {
    const h = harness();
    h.conversations.load.mockRejectedValueOnce({ code: 'CONVERSATION_NOT_FOUND' });
    await expect(h.service.action('other-user', 'conversation-1', 'private-bearer', { type: 'preview' })).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' });
    expect(h.calls).toHaveLength(0);
  });
});
