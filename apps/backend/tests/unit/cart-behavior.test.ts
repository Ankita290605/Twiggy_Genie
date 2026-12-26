import { Prisma, type PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { CartService } from '../../src/modules/cart/cart.service.js';
import { EtaService } from '../../src/modules/commerce/eta.service.js';

function harness() {
  const userId = 'b353735d-d9f0-4f15-9356-43204bf6128d';
  const profile = { userId, city: 'Bengaluru', latitude: null, longitude: null, diet: 'veg', allergens: ['peanut'], defaultBudget: new Prisma.Decimal('500.00') };
  const restaurants = new Map([
    ['R001', { id: 'R001', name: 'First', city: 'Bengaluru', isOpen: true, lat: new Prisma.Decimal('12.971600'), lng: new Prisma.Decimal('77.594600') }],
    ['R002', { id: 'R002', name: 'Second', city: 'Bengaluru', isOpen: true, lat: new Prisma.Decimal('12.971600'), lng: new Prisma.Decimal('77.594600') }],
  ]);
  const dishes = new Map([
    ['D0001', { id: 'D0001', restaurantId: 'R001', name: 'Safe', vegType: 'veg', jainFriendly: true, spiceLevel: 0, allergens: [], price: new Prisma.Decimal('0.10'), prepMinutes: 10, rating: new Prisma.Decimal('4.5') }],
    ['D0002', { id: 'D0002', restaurantId: 'R002', name: 'Other', vegType: 'veg', jainFriendly: true, spiceLevel: 1, allergens: [], price: new Prisma.Decimal('0.20'), prepMinutes: 15, rating: new Prisma.Decimal('4.5') }],
    ['D0003', { id: 'D0003', restaurantId: 'R001', name: 'Peanut', vegType: 'veg', jainFriendly: true, spiceLevel: 1, allergens: ['peanut'], price: new Prisma.Decimal('50.00'), prepMinutes: 15, rating: new Prisma.Decimal('4.5') }],
  ]);
  let cart: { id: string; userId: string; restaurantId: string | null; version: number } | null = null;
  const items = new Map<string, { id: string; cartId: string; dishId: string; quantity: number }>();
  const reads = { profile: 0, cartAfterLock: 0, itemCount: 0 };
  const tx = {
    $queryRaw: async () => cart ? [{ ...cart }] : [],
    userProfile: { findUnique: async () => { reads.profile++; return profile; } },
    dish: { findUnique: async ({ where }: { where: { id: string } }) => { const dish = dishes.get(where.id); return dish ? { ...dish, restaurant: restaurants.get(dish.restaurantId) } : null; } },
    cart: {
      findUniqueOrThrow: async () => { reads.cartAfterLock++; return cart; },
      findUnique: async () => cart ? { ...cart, restaurant: cart.restaurantId ? restaurants.get(cart.restaurantId) : null, items: [...items.values()].map((item) => ({ ...item, dish: dishes.get(item.dishId) })) } : null,
      update: async ({ data }: { data: { restaurantId: string | null; version: { increment: number } } }) => { if (cart) { cart.restaurantId = data.restaurantId; cart.version += data.version.increment; } return tx.cart.findUnique(); },
    },
    cartItem: {
      upsert: async ({ where, create, update }: { where: { cartId_dishId: { dishId: string } }; create: { cartId: string; dishId: string; quantity: number }; update: { quantity: { increment: number } } }) => {
        const existing = items.get(where.cartId_dishId.dishId);
        if (existing) { existing.quantity += update.quantity.increment; return existing; }
        const created = { id: `${create.dishId}-item`, ...create };
        items.set(create.dishId, created);
        return created;
      },
      findUnique: async ({ where }: { where: { cartId_dishId: { dishId: string } } }) => { const item = items.get(where.cartId_dishId.dishId); const dish = dishes.get(where.cartId_dishId.dishId); return item && dish ? { ...item, dish: { ...dish, restaurant: restaurants.get(dish.restaurantId) } } : null; },
      create: async ({ data }: { data: { cartId: string; dishId: string; quantity: number } }) => { items.set(data.dishId, { id: `${data.dishId}-item`, ...data }); },
      update: async ({ where, data }: { where: { id: string }; data: { quantity: number } }) => { const item = [...items.values()].find((value) => value.id === where.id); if (item) item.quantity = data.quantity; },
      delete: async ({ where }: { where: { id: string } }) => { const item = [...items.values()].find((value) => value.id === where.id); if (item) items.delete(item.dishId); },
      deleteMany: async ({ where }: { where: { dishId?: string } }) => { const count = where.dishId ? Number(items.delete(where.dishId)) : items.size; if (!where.dishId) items.clear(); return { count }; },
      count: async () => { reads.itemCount++; return items.size; },
    },
  };
  const db = { ...tx, cart: { ...tx.cart, findUnique: async ({ where }: { where: { userId?: string; id?: string } }) => {
    if (!cart || (where.userId && where.userId !== cart.userId)) return null;
    return tx.cart.findUnique();
  }, create: async ({ data }: { data: { userId: string } }) => { cart = { id: '83dcbbde-2a8e-4d85-af47-3e969619e257', userId: data.userId, restaurantId: null, version: 0 }; return cart; } }, $transaction: async (work: (value: typeof tx) => Promise<unknown>) => work(tx) } as unknown as PrismaClient;
  return { service: new CartService(db, new EtaService()), userId, profile, restaurants, dishes, items, reads, getCart: () => cart };
}

async function code(work: () => Promise<unknown>): Promise<string> { try { await work(); return 'NO_ERROR'; } catch (error) { return (error as { code: string }).code; } }

describe('cart behavior (mocked persistence)', () => {
  it('returns an empty cart, merges quantities exactly, and increments versions', async () => {
    const h = harness();
    expect((await h.service.get(h.userId)).items).toEqual([]);
    await h.service.add(h.userId, { dishId: 'D0001', quantity: 1, replaceCart: false });
    const merged = await h.service.add(h.userId, { dishId: 'D0001', quantity: 2, replaceCart: false });
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0]?.quantity).toBe(3);
    expect(merged.totalAmount).toBe('0.30');
    expect(merged.version).toBe(2);
  });
  it('requires explicit restaurant replacement and clears the old items atomically', async () => {
    const h = harness();
    await h.service.add(h.userId, { dishId: 'D0001', quantity: 1, replaceCart: false });
    expect(await code(() => h.service.add(h.userId, { dishId: 'D0002', quantity: 1, replaceCart: false }))).toBe('CART_RESTAURANT_CONFLICT');
    expect(h.items.has('D0001')).toBe(true);
    const replaced = await h.service.add(h.userId, { dishId: 'D0002', quantity: 1, replaceCart: true });
    expect(replaced.restaurant?.id).toBe('R002');
    expect(replaced.items.map((item) => item.dishId)).toEqual(['D0002']);
    expect(replaced.version).toBe(2);
  });
  it('rejects allergens and closed restaurants, and removes the restaurant when empty', async () => {
    const h = harness();
    expect(await code(() => h.service.add(h.userId, { dishId: 'D0003', quantity: 1, replaceCart: false }))).toBe('ALLERGEN_CONFLICT');
    h.restaurants.get('R002')!.isOpen = false;
    expect(await code(() => h.service.add(h.userId, { dishId: 'D0002', quantity: 1, replaceCart: false }))).toBe('RESTAURANT_CLOSED');
    await h.service.add(h.userId, { dishId: 'D0001', quantity: 1, replaceCart: false });
    const emptied = await h.service.setQuantity(h.userId, 'D0001', 0);
    expect(emptied.items).toHaveLength(0);
    expect(emptied.restaurant).toBeNull();
    expect(emptied.version).toBe(2);
  });
  it('reports newly incompatible cart items without silently removing them', async () => {
    const h = harness();
    await h.service.add(h.userId, { dishId: 'D0001', quantity: 1, replaceCart: false });
    h.profile.diet = 'jain';
    h.dishes.get('D0001')!.jainFriendly = false;
    const current = await h.service.get(h.userId);
    expect(current.issues).toContain('DIET_INCOMPATIBLE');
    expect(current.items).toHaveLength(1);
    expect(h.items.has('D0001')).toBe(true);
  });
  it('updates a positive quantity under the row lock without redundant transaction reads', async () => {
    const h = harness();
    await h.service.add(h.userId, { dishId: 'D0001', quantity: 1, replaceCart: false });
    h.reads.profile = 0;
    h.reads.cartAfterLock = 0;
    h.reads.itemCount = 0;
    const updated = await h.service.setQuantity(h.userId, 'D0001', 2);
    expect(updated.items[0]?.quantity).toBe(2);
    expect(updated.version).toBe(2);
    expect(h.reads).toEqual({ profile: 1, cartAfterLock: 0, itemCount: 0 });
  });
});
