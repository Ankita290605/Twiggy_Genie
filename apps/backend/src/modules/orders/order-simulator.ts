import type { OrderStatus, PrismaClient } from '@prisma/client';
import { logger } from '../../config/logger.js';
import type { SimulationSchedule } from './orders.service.js';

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
      const due = await this.prisma.order.findMany({ where: { status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] }, nextStatusAt: { lte: this.now() } }, orderBy: [{ nextStatusAt: 'asc' }, { id: 'asc' }], take: this.batchSize, select: { id: true } });
      let advanced = 0;
      for (const candidate of due) {
        const changed = await this.prisma.$transaction(async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM public.orders WHERE id = ${candidate.id}::uuid FOR UPDATE SKIP LOCKED`;
          if (!locked[0]) return false;
          const order = await tx.order.findUniqueOrThrow({ where: { id: candidate.id } });
          if (!order.nextStatusAt || order.nextStatusAt > this.now()) return false;
          const next = nextTransition(order.status, this.schedule);
          if (!next) return false;
          await tx.order.update({ where: { id: order.id }, data: { status: next.status, nextStatusAt: next.offsetSeconds === null ? null : new Date(order.createdAt.getTime() + next.offsetSeconds * 1000) } });
          await tx.orderStatusHistory.create({ data: { orderId: order.id, previousStatus: order.status, newStatus: next.status } });
          return true;
        });
        if (changed) advanced++;
      }
      return advanced;
    } finally { this.running = false; }
  }
}
