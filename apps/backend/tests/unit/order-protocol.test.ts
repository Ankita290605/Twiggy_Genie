/* eslint-disable @typescript-eslint/no-explicit-any -- focused Prisma transaction test double */
import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { OrderService } from '../../src/modules/orders/orders.service.js';
import type { CartService } from '../../src/modules/cart/cart.service.js';

function harness(totalAmount: string) {
  const userId = 'b353735d-d9f0-4f15-9356-43204bf6128d';
  const cart: { id: string; userId: string; version: number; restaurantId: string | null } = { id: '83dcbbde-2a8e-4d85-af47-3e969619e257', userId, version: 0, restaurantId: 'R001' };
  const profile = { userId, diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', latitude: null, longitude: null, deliveryAddress: 'Test address, Bengaluru' };
  const confirmations = new Map<string, Record<string, any>>();
  const orders: Array<Record<string, any>> = [];
  let clock = new Date('2026-12-25T12:00:00.000Z');
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray) => strings[0]?.includes('order_confirmations') ? [{ id: '31905c4d-930e-4a9b-83dc-97a1247a258f' }] : [{ ...cart }],
    cart: {
      findUniqueOrThrow: async () => ({ ...cart }),
      update: async ({ data }: { data: { version: { increment: number }; restaurantId: string | null } }) => { cart.version += data.version.increment; cart.restaurantId = data.restaurantId; },
    },
    userProfile: { findUnique: async () => ({ ...profile }) },
    orderConfirmation: {
      create: async ({ data }: { data: Record<string, any> }) => { const row = { id: '31905c4d-930e-4a9b-83dc-97a1247a258f', ...data, snapshot: JSON.parse(JSON.stringify(data.snapshot)), consumedAt: null, initialApprovedAt: null, extraApprovalHash: null }; confirmations.set(row.id, row); return row; },
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => confirmations.get(where.id),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { Object.assign(confirmations.get(where.id)!, data); },
    },
    order: { create: async ({ data }: { data: Record<string, any> }) => {
      const row = { id: '6c28ce4e-a29a-4605-bdf5-aac542c8a766', restaurantId: data.restaurantId, status: data.status, totalAmount: data.totalAmount, deliveryAddress: data.deliveryAddress, estimatedDeliveryAt: data.estimatedDeliveryAt, nextStatusAt: data.nextStatusAt, cancellationReason: null, cancelledAt: null, createdAt: clock, items: data.items.create.map((item: Record<string, unknown>) => ({ id: 'item-id', ...item })), history: [{ previousStatus: null, newStatus: 'PLACED', createdAt: clock }] }; orders.push(row); return row;
    } },
    cartItem: { deleteMany: async () => ({ count: 1 }) },
  };
  const db = { cart: { findUnique: async () => ({ ...cart }) }, $transaction: async (work: (value: typeof tx) => Promise<unknown>) => work(tx) } as unknown as PrismaClient;
  const summary = vi.fn(async () => ({ id: cart.id, version: cart.version, restaurant: { id: 'R001', name: 'Test restaurant', city: 'Bengaluru', isOpen: true }, items: [{ id: 'item-id', dishId: 'D0001', name: 'Test dish', quantity: 1, unitPrice: totalAmount, subtotal: totalAmount, issues: [] }], totalAmount, eta: { distanceKm: 1, preparationMinutes: 10, travelMinutes: 3, estimatedDeliveryMinutes: 13 }, issues: [], defaultBudget: null }));
  const cartService = { summary } as unknown as CartService;
  const service = new OrderService(db, cartService, { acceptedSeconds: 15, preparingSeconds: 30, outForDeliverySeconds: 90, deliveredSeconds: 150 }, () => clock);
  return { service, userId, cart, profile, confirmations, orders, summary, advance: (milliseconds: number) => { clock = new Date(clock.getTime() + milliseconds); } };
}

async function errorCode(work: () => Promise<unknown>): Promise<string> {
  try { await work(); return 'NO_ERROR'; }
  catch (error) { return (error as { code: string }).code; }
}

describe('order preview and confirmation protocol (mocked persistence)', () => {
  it('locks a temporary delivery address into preview and revalidates it at placement without changing the profile', async () => {
    const h = harness('184.00');
    const destination = { city: 'Delhi' as const, deliveryAddress: '24 Connaught Place, New Delhi' };
    const preview = await h.service.preview(h.userId, { destination });
    expect(preview.deliveryAddress).toBe(destination.deliveryAddress);
    expect(preview.destinationApproximate).toBe(true);
    expect(h.summary).toHaveBeenCalledWith(expect.anything(), h.userId, h.cart.id, expect.anything(), undefined, destination);
    const snapshot = h.confirmations.get(preview.confirmationId)?.snapshot;
    expect(snapshot).toMatchObject({ deliveryAddress: destination.deliveryAddress, destination, profile: { city: 'Delhi', latitude: null, longitude: null } });
    const placed = await h.service.place(h.userId, { confirmationId: preview.confirmationId, approval: 'PLACE_ORDER' });
    expect(placed.order.deliveryAddress).toBe(destination.deliveryAddress);
    expect(h.profile.deliveryAddress).toBe('Test address, Bengaluru');
  });
  it('does not create an order on preview and places exactly INR 2000 without extra approval', async () => {
    const h = harness('2000.00');
    const preview = await h.service.preview(h.userId, {});
    expect(preview.requiresExtraConfirmation).toBe(false);
    expect(h.orders).toHaveLength(0);
    const placed = await h.service.place(h.userId, { confirmationId: preview.confirmationId, approval: 'PLACE_ORDER' });
    expect(placed.order.status).toBe('PLACED');
    expect(placed.order.totalAmount).toBe('2000.00');
    expect(h.orders).toHaveLength(1);
    expect(h.cart.version).toBe(1);
    expect(await errorCode(() => h.service.place(h.userId, { confirmationId: preview.confirmationId, approval: 'PLACE_ORDER' }))).toBe('CONFIRMATION_CONSUMED');
  });
  it('requires a distinct high-value challenge above INR 2000', async () => {
    const h = harness('2000.01');
    const preview = await h.service.preview(h.userId, {});
    expect(preview.requiresExtraConfirmation).toBe(true);
    let challenge = '';
    try { await h.service.place(h.userId, { confirmationId: preview.confirmationId, approval: 'PLACE_ORDER' }); }
    catch (error) { expect((error as { code: string }).code).toBe('EXTRA_CONFIRMATION_REQUIRED'); challenge = ((error as { details: { extraApprovalToken: string } }).details.extraApprovalToken); }
    expect(challenge.length).toBeGreaterThan(20);
    expect(h.orders).toHaveLength(0);
    expect(await errorCode(() => h.service.place(h.userId, { confirmationId: preview.confirmationId, approval: 'PLACE_ORDER', extraApproval: 'CONFIRM_HIGH_VALUE', extraApprovalToken: 'wrong-token-that-is-long-enough' }))).toBe('EXTRA_CONFIRMATION_REQUIRED');
    const placed = await h.service.place(h.userId, { confirmationId: preview.confirmationId, approval: 'PLACE_ORDER', extraApproval: 'CONFIRM_HIGH_VALUE', extraApprovalToken: challenge });
    expect(placed.order.totalAmount).toBe('2000.01');
    expect(h.orders).toHaveLength(1);
  });
  it('rejects stale cart versions, changed profile snapshots, and expired confirmations', async () => {
    const stale = harness('100.00');
    const stalePreview = await stale.service.preview(stale.userId, {});
    stale.cart.version++;
    expect(await errorCode(() => stale.service.place(stale.userId, { confirmationId: stalePreview.confirmationId, approval: 'PLACE_ORDER' }))).toBe('CONFIRMATION_STALE');
    expect(stale.orders).toHaveLength(0);

    const changed = harness('100.00');
    const changedPreview = await changed.service.preview(changed.userId, {});
    changed.profile.deliveryAddress = 'Changed delivery address';
    expect(await errorCode(() => changed.service.place(changed.userId, { confirmationId: changedPreview.confirmationId, approval: 'PLACE_ORDER' }))).toBe('CONFIRMATION_STALE');

    const expired = harness('100.00');
    const expiredPreview = await expired.service.preview(expired.userId, {});
    expired.advance(300001);
    expect(await errorCode(() => expired.service.place(expired.userId, { confirmationId: expiredPreview.confirmationId, approval: 'PLACE_ORDER' }))).toBe('CONFIRMATION_EXPIRED');
  });
  it('enforces explicit total and ETA limits before creating a confirmation', async () => {
    const h = harness('500.00');
    expect(await errorCode(() => h.service.preview(h.userId, { maxTotal: 499 }))).toBe('BUDGET_EXCEEDED');
    expect(await errorCode(() => h.service.preview(h.userId, { maxEtaMinutes: 12 }))).toBe('ETA_EXCEEDED');
    expect(h.confirmations.size).toBe(0);
  });
});
