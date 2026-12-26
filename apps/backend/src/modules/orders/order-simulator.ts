import crypto from 'node:crypto';
import type { OrderStatus, PrismaClient } from '@prisma/client';
import { logger } from '../../config/logger.js';
import type { SimulationSchedule } from './orders.service.js';
import { publishOrderStatus } from './order-events.js';

export function nextTransition(status: OrderStatus, schedule: SimulationSchedule): { status: OrderStatus; offsetSeconds: number | null } | null {
  switch (status) {
    case 'PLACED': return { status: 'ACCEPTED', offsetSeconds: schedule.preparingSeconds };
    case 'ACCEPTED': return { status: 'PREPARING', offsetSeconds: schedule.outForDeliverySeconds };
    case 'PREPARING': return { status: 'OUT_FOR_DELIVERY', offsetSeconds: schedule.deliveredSeconds };
    case 'OUT_FOR_DELIVERY': return { status: 'DELIVERED', offsetSeconds: null };
    case 'DELIVERED': case 'CANCELLED': return null;
  }
}

export class OrderSimulator {
  private running = false;
  private timer: NodeJS.Timeout | null = null;
  private pending: Promise<number> | null = null;
  constructor(private readonly prisma: PrismaClient, private readonly schedule: SimulationSchedule, private readonly pollMs = 5000, private readonly batchSize = 50, private readonly now: () => Date = () => new Date()) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.running) return;
      const work = this.tick();
      this.pending = work;
      void work.catch((error) => logger.error('Order simulator tick failed.', { errorName: error instanceof Error ? error.name : 'UnknownError' })).finally(() => { if (this.pending === work) this.pending = null; });
    }, this.pollMs);
    this.timer.unref();
  }
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.pending?.catch(() => undefined);
  }

  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = await this.prisma.order.findMany({ where: { status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] }, nextStatusAt: { lte: this.now() } }, orderBy: [{ nextStatusAt: 'asc' }, { id: 'asc' }], take: this.batchSize, select: { id: true, status: true, createdAt: true } });
      let advanced = 0;
      for (const candidate of due) {
        const next = nextTransition(candidate.status, this.schedule);
        if (!next) continue;
        const nextAt = next.offsetSeconds === null ? null : new Date(candidate.createdAt.getTime() + next.offsetSeconds * 1000);
        // One PostgreSQL statement locks, rechecks, updates, and records history atomically.
        // A failed statement rolls back both writes; the next tick can safely retry.
        const changed = await this.prisma.$queryRaw<Array<{ new_status: OrderStatus }>>`
          WITH due AS (
            SELECT id, status FROM public.orders
            WHERE id = ${candidate.id}::uuid
              AND status = ${candidate.status}::public."OrderStatus"
              AND next_status_at <= ${this.now()}::timestamptz
            FOR UPDATE SKIP LOCKED
          ), updated AS (
            UPDATE public.orders AS o
            SET status = ${next.status}::public."OrderStatus", next_status_at = ${nextAt}::timestamptz, updated_at = NOW()
            FROM due WHERE o.id = due.id
            RETURNING o.id, due.status AS previous_status, o.status AS new_status
          )
          INSERT INTO public.order_status_history (id, order_id, previous_status, new_status)
          SELECT ${crypto.randomUUID()}::uuid, id, previous_status, new_status FROM updated
          RETURNING new_status
        `;
        if (changed[0]) { advanced++; publishOrderStatus(candidate.id, changed[0].new_status); }
      }
      return advanced;
    } finally { this.running = false; }
  }
}
