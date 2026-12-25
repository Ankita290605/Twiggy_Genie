import type { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { OrderSimulator } from '../../src/modules/orders/order-simulator.js';

describe('PostgreSQL-backed simulator scheduling (mocked persistence)', () => {
  it('advances due orders one step at a time, records history, and resumes from persisted state', async () => {
    const createdAt = new Date('2026-12-25T12:00:00Z');
    let now = new Date(createdAt.getTime() + 15000);
    const order = { id: '6c28ce4e-a29a-4605-bdf5-aac542c8a766', status: 'PLACED', createdAt, nextStatusAt: new Date(createdAt.getTime() + 15000) };
    const history: Array<{ previousStatus: string; newStatus: string }> = [];
    const tx = {
      $queryRaw: async () => [{ id: order.id }],
      order: {
        findUniqueOrThrow: async () => ({ ...order }),
        update: async ({ data }: { data: { status: string; nextStatusAt: Date | null } }) => { order.status = data.status; order.nextStatusAt = data.nextStatusAt as Date; },
      },
      orderStatusHistory: { create: async ({ data }: { data: { previousStatus: string; newStatus: string } }) => { history.push(data); } },
    };
    const db = {
      order: { findMany: async () => order.nextStatusAt && order.nextStatusAt <= now && !['CANCELLED', 'DELIVERED'].includes(order.status) ? [{ id: order.id }] : [] },
      $transaction: async (work: (value: typeof tx) => Promise<unknown>) => work(tx),
    } as unknown as PrismaClient;
    const schedule = { acceptedSeconds: 15, preparingSeconds: 30, outForDeliverySeconds: 90, deliveredSeconds: 150 };
    const simulator = new OrderSimulator(db, schedule, 5000, 50, () => now);
    expect(await simulator.tick()).toBe(1);
    expect(order.status).toBe('ACCEPTED');
    expect(history[0]).toMatchObject({ previousStatus: 'PLACED', newStatus: 'ACCEPTED' });
    expect(await simulator.tick()).toBe(0);
    now = new Date(createdAt.getTime() + 150000);
    const restarted = new OrderSimulator(db, schedule, 5000, 50, () => now);
    expect(await restarted.tick()).toBe(1);
    expect(order.status).toBe('PREPARING');
    expect(await restarted.tick()).toBe(1);
    expect(order.status).toBe('OUT_FOR_DELIVERY');
    expect(await restarted.tick()).toBe(1);
    expect(order.status).toBe('DELIVERED');
    expect(order.nextStatusAt).toBeNull();
    expect(history).toHaveLength(4);
    expect(await restarted.tick()).toBe(0);
  });
});
