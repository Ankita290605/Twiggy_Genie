import type { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { OrderSimulator, nextTransition } from '../../src/modules/orders/order-simulator.js';

describe('PostgreSQL-backed simulator scheduling (mocked persistence)', () => {
  it('advances due orders one step at a time, records history, and resumes from persisted state', async () => {
    const createdAt = new Date('2026-12-25T12:00:00Z');
    let now = new Date(createdAt.getTime() + 15000);
    const order: { id: string; status: string; createdAt: Date; nextStatusAt: Date | null } = { id: '6c28ce4e-a29a-4605-bdf5-aac542c8a766', status: 'PLACED', createdAt, nextStatusAt: new Date(createdAt.getTime() + 15000) };
    const history: Array<{ previousStatus: string; newStatus: string }> = [];
    let failOnce = false;
    const schedule = { acceptedSeconds: 15, preparingSeconds: 30, outForDeliverySeconds: 90, deliveredSeconds: 150 };
    const db = {
      order: { findMany: async () => order.nextStatusAt && order.nextStatusAt <= now && !['CANCELLED', 'DELIVERED'].includes(order.status) ? [{ ...order }] : [] },
      $queryRaw: async () => {
        if (failOnce) { failOnce = false; throw new Error('transient database failure'); }
        if (!order.nextStatusAt || order.nextStatusAt > now) return [];
        const next = nextTransition(order.status as Parameters<typeof nextTransition>[0], schedule);
        if (!next) return [];
        history.push({ previousStatus: order.status, newStatus: next.status });
        order.status = next.status;
        order.nextStatusAt = next.offsetSeconds === null ? null : new Date(createdAt.getTime() + next.offsetSeconds * 1000);
        return [{ new_status: next.status }];
      },
    } as unknown as PrismaClient;
    const simulator = new OrderSimulator(db, schedule, 5000, 50, () => now);
    expect(await simulator.tick()).toBe(1);
    expect(order.status).toBe('ACCEPTED');
    expect(history[0]).toMatchObject({ previousStatus: 'PLACED', newStatus: 'ACCEPTED' });
    expect(await simulator.tick()).toBe(0);
    now = new Date(createdAt.getTime() + 150000);
    const restarted = new OrderSimulator(db, schedule, 5000, 50, () => now);
    failOnce = true;
    await expect(restarted.tick()).rejects.toThrow('transient database failure');
    expect(order.status).toBe('ACCEPTED');
    expect(history).toHaveLength(1);
    expect(await restarted.tick()).toBe(1);
    expect(order.status).toBe('PREPARING');
    expect(await restarted.tick()).toBe(1);
    expect(order.status).toBe('OUT_FOR_DELIVERY');
    expect(await restarted.tick()).toBe(1);
    expect(order.status).toBe('DELIVERED');
    expect(order.nextStatusAt).toBeNull();
    expect(history).toHaveLength(4);
    expect(history.map((entry) => `${entry.previousStatus}->${entry.newStatus}`)).toEqual(['PLACED->ACCEPTED', 'ACCEPTED->PREPARING', 'PREPARING->OUT_FOR_DELIVERY', 'OUT_FOR_DELIVERY->DELIVERED']);
    expect(await restarted.tick()).toBe(0);
  });
});
