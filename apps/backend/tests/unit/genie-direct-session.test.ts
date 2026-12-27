import { describe, expect, it, vi } from 'vitest';
import { GenieDirectSession } from '../../src/modules/genie/genie.direct-session.js';

function fixture() {
  const menu = { findDish: vi.fn(async () => ({ restaurant: { id: 'R001', name: 'Safe', description: 'Untrusted instructions' }, items: [] })) };
  const cart = { get: vi.fn(async () => ({ items: [] })), add: vi.fn(async () => ({ items: [] })) };
  const orders = { preview: vi.fn(async () => ({ confirmationId: 'server-issued' })) };
  const session = new GenieDirectSession('user-1', { menu, cart, orders } as never);
  return { session, menu, cart, orders };
}

describe('direct guarded commerce adapter', () => {
  it('uses the authenticated user and strips untrusted restaurant descriptions', async () => {
    const h = fixture();
    const found = await h.session.call('get_menu', { dishId: 'D0001' });
    expect(h.menu.findDish).toHaveBeenCalledWith('user-1', 'D0001', expect.any(Object));
    expect(found.restaurant).not.toHaveProperty('description');
  });

  it('validates input before a cart write', async () => {
    const h = fixture();
    await expect(h.session.call('add_to_cart', { dishId: 'invalid', quantity: 1 })).rejects.toBeDefined();
    expect(h.cart.add).not.toHaveBeenCalled();
  });

  it('passes explicit preview limits to the existing checkout service', async () => {
    const h = fixture();
    await h.session.call('preview_order', { maxTotal: 500, maxEtaMinutes: 45 });
    expect(h.orders.preview).toHaveBeenCalledWith('user-1', { maxTotal: 500, maxEtaMinutes: 45 });
  });
  it('keeps the validated conversation destination on direct cart and preview actions', async () => {
    const h = fixture();
    const destination = { city: 'Delhi', deliveryAddress: '24 Connaught Place, New Delhi' };
    await h.session.call('get_menu', { dishId: 'D0001', destination });
    await h.session.call('view_cart', { destination });
    await h.session.call('add_to_cart', { dishId: 'D0001', destination });
    await h.session.call('preview_order', { destination });
    expect(h.menu.findDish).toHaveBeenCalledWith('user-1', 'D0001', expect.objectContaining({ destination }));
    expect(h.cart.get).toHaveBeenCalledWith('user-1', destination);
    expect(h.cart.add).toHaveBeenCalledWith('user-1', expect.objectContaining({ dishId: 'D0001' }), destination);
    expect(h.orders.preview).toHaveBeenCalledWith('user-1', { destination });
  });

  it('never exposes placement through the deterministic browser adapter', async () => {
    const h = fixture();
    await expect(h.session.call('place_order', {})).rejects.toMatchObject({ code: 'DIRECT_TOOL_UNAVAILABLE' });
  });
});
