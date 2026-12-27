import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Prisma, type Cart, type Order, type PrismaClient } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { publishOrderStatus } from './order-events.js';
import { CartService, type Tx, withLockedCart } from '../cart/cart.service.js';
import { getCommerceProfile } from '../commerce/safety.js';
import { profileAtDestination, type DestinationOverride } from '../commerce/destination.js';
import type { PlaceOrderInput, PreviewInput } from './orders.schemas.js';

export interface SimulationSchedule { acceptedSeconds: number; preparingSeconds: number; outForDeliverySeconds: number; deliveredSeconds: number; }
type Snapshot = {
  cartId: string; cartVersion: number; restaurantId: string;
  items: Array<{ dishId: string; name: string; quantity: number; unitPrice: string; subtotal: string }>;
  totalAmount: string; etaMinutes: number; deliveryAddress: string;
  profile: { diet: string; allergens: string[]; city: string | null; latitude: string | null; longitude: string | null };
  maxTotal: number | null; maxEtaMinutes: number | null;
  destination?: DestinationOverride;
};

function hash(value: string): string { return crypto.createHash('sha256').update(value).digest('hex'); }

export class OrderService {
  constructor(private readonly prisma: PrismaClient, private readonly cart: CartService, private readonly schedule: SimulationSchedule, private readonly now: () => Date = () => new Date()) {}

  private async quote(tx: Tx, userId: string, cart: Cart, limits: PreviewInput): Promise<{ snapshot: Snapshot; summary: Awaited<ReturnType<CartService['summary']>> }> {
    const profile = await getCommerceProfile(tx, userId);
    const summary = await this.cart.summary(tx, userId, cart.id, profile, undefined, limits.destination);
    if (summary.items.length === 0 || !summary.restaurant) throw AppError.conflict('Cart is empty.', 'CART_EMPTY');
    if (summary.issues.length) throw new AppError(409, summary.issues[0] ?? 'CART_INVALID', 'Cart is no longer eligible for checkout.', { issues: summary.issues });
    const effectiveProfile = profileAtDestination(profile, limits.destination);
    if (!effectiveProfile.deliveryAddress) throw AppError.badRequest('Set a delivery address before checkout.', undefined, 'DELIVERY_ADDRESS_REQUIRED');
    if (!summary.eta) throw AppError.conflict('Delivery estimate unavailable.', 'ETA_UNAVAILABLE');
    const total = new Prisma.Decimal(summary.totalAmount);
    if (limits.maxTotal !== undefined && total.gt(limits.maxTotal)) throw AppError.conflict('Order exceeds the explicit maximum total.', 'BUDGET_EXCEEDED');
    if (limits.maxEtaMinutes !== undefined && summary.eta.estimatedDeliveryMinutes > limits.maxEtaMinutes) throw AppError.conflict('Delivery estimate exceeds the explicit maximum.', 'ETA_EXCEEDED');
    const snapshot: Snapshot = {
      cartId: cart.id, cartVersion: cart.version, restaurantId: summary.restaurant.id,
      items: summary.items.map((item) => ({ dishId: item.dishId, name: item.name, quantity: item.quantity, unitPrice: item.unitPrice, subtotal: item.subtotal })),
      totalAmount: summary.totalAmount, etaMinutes: summary.eta.estimatedDeliveryMinutes, deliveryAddress: effectiveProfile.deliveryAddress,
      profile: { diet: profile.diet, allergens: [...profile.allergens], city: effectiveProfile.city, latitude: effectiveProfile.latitude?.toFixed(6) ?? null, longitude: effectiveProfile.longitude?.toFixed(6) ?? null },
      maxTotal: limits.maxTotal ?? null, maxEtaMinutes: limits.maxEtaMinutes ?? null,
      ...(limits.destination ? { destination: limits.destination } : {}),
    };
    return { snapshot, summary };
  }

  async preview(userId: string, input: PreviewInput) {
    return withLockedCart(this.prisma, userId, async (tx, cart) => {
      const { snapshot, summary } = await this.quote(tx, userId, cart, input);
      const now = this.now();
      const requiresExtraConfirmation = new Prisma.Decimal(snapshot.totalAmount).gt(2000);
      const confirmation = await tx.orderConfirmation.create({ data: { userId, cartId: cart.id, cartVersion: cart.version, quotedTotal: new Prisma.Decimal(snapshot.totalAmount), snapshot: snapshot as unknown as Prisma.InputJsonValue, requiresExtraConfirmation, expiresAt: new Date(now.getTime() + 300000) } });
      return { confirmationId: confirmation.id, expiresAt: confirmation.expiresAt.toISOString(), cartVersion: cart.version, restaurant: summary.restaurant, items: summary.items, totalAmount: summary.totalAmount, deliveryAddress: snapshot.deliveryAddress, ...(input.destination ? { destinationApproximate: true } : {}), estimatedDeliveryMinutes: snapshot.etaMinutes, estimatedDeliveryAt: new Date(now.getTime() + snapshot.etaMinutes * 60000).toISOString(), requiresExtraConfirmation, defaultBudget: summary.defaultBudget };
    });
  }

  async place(userId: string, input: PlaceOrderInput): Promise<{ order: ReturnType<OrderService['mapOrder']> } | never> {
    const result = await withLockedCart(this.prisma, userId, async (tx, cart) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM public.order_confirmations WHERE id = ${input.confirmationId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
      if (!rows[0]) throw AppError.notFound('Confirmation not found.', 'CONFIRMATION_NOT_FOUND');
      const confirmation = await tx.orderConfirmation.findUniqueOrThrow({ where: { id: rows[0].id } });
      const now = this.now();
      if (confirmation.consumedAt) throw AppError.conflict('Confirmation already consumed.', 'CONFIRMATION_CONSUMED');
      if (confirmation.expiresAt <= now) throw AppError.conflict('Confirmation expired.', 'CONFIRMATION_EXPIRED');
      if (confirmation.cartId !== cart.id || confirmation.cartVersion !== cart.version) throw AppError.conflict('Cart changed after preview.', 'CONFIRMATION_STALE');
      const prior = confirmation.snapshot as Snapshot;
      const { snapshot } = await this.quote(tx, userId, cart, { maxTotal: prior.maxTotal ?? undefined, maxEtaMinutes: prior.maxEtaMinutes ?? undefined, destination: prior.destination });
      if (!isDeepStrictEqual(snapshot, prior) || !confirmation.quotedTotal.eq(snapshot.totalAmount)) throw AppError.conflict('Order details changed after preview.', 'CONFIRMATION_STALE');
      if (confirmation.requiresExtraConfirmation) {
        if (!confirmation.initialApprovedAt || !input.extraApprovalToken) {
          const challenge = crypto.randomBytes(32).toString('base64url');
          await tx.orderConfirmation.update({ where: { id: confirmation.id }, data: { initialApprovedAt: now, extraApprovalHash: hash(challenge) } });
          return { challenge };
        }
        if (input.extraApproval !== 'CONFIRM_HIGH_VALUE' || !confirmation.extraApprovalHash || !crypto.timingSafeEqual(Buffer.from(hash(input.extraApprovalToken), 'hex'), Buffer.from(confirmation.extraApprovalHash, 'hex'))) {
          throw AppError.conflict('A separate high-value approval is required.', 'EXTRA_CONFIRMATION_REQUIRED');
        }
      }
      const order = await tx.order.create({ data: {
        userId, restaurantId: snapshot.restaurantId, confirmationId: confirmation.id, status: 'PLACED', totalAmount: new Prisma.Decimal(snapshot.totalAmount), deliveryAddress: snapshot.deliveryAddress,
        estimatedDeliveryAt: new Date(now.getTime() + snapshot.etaMinutes * 60000), nextStatusAt: new Date(now.getTime() + this.schedule.acceptedSeconds * 1000),
        items: { create: snapshot.items.map((item) => ({ dishId: item.dishId, dishName: item.name, quantity: item.quantity, unitPrice: new Prisma.Decimal(item.unitPrice), subtotal: new Prisma.Decimal(item.subtotal) })) },
        history: { create: { previousStatus: null, newStatus: 'PLACED' } },
      }, include: { items: true, history: true } });
      await tx.orderConfirmation.update({ where: { id: confirmation.id }, data: { consumedAt: now } });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: null, version: { increment: 1 } } });
      return { order: this.mapOrder(order) };
    });
    if ('challenge' in result) throw new AppError(409, 'EXTRA_CONFIRMATION_REQUIRED', 'A separate high-value approval is required.', { extraApprovalToken: result.challenge, confirmationId: input.confirmationId });
    publishOrderStatus(result.order.id, result.order.status);
    return result;
  }

  async list(userId: string, page: number, limit: number) {
    const rows = await this.prisma.order.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit + 1, include: { items: true } });
    return { items: rows.slice(0, limit).map((order) => this.mapOrder(order)), page, limit, hasMore: rows.length > limit };
  }

  async get(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId }, include: { items: true, history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } } });
    if (!order) throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');
    return this.mapOrder(order);
  }

  async getByConfirmation(userId: string, confirmationId: string) {
    const order = await this.prisma.order.findFirst({ where: { confirmationId, userId }, include: { items: true, history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } } });
    if (!order) throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');
    return this.mapOrder(order);
  }

  async cancel(userId: string, orderId: string, reason?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM public.orders WHERE id = ${orderId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
      if (!rows[0]) throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');
      const current = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      if (current.status === 'CANCELLED') {
        const prior = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } } });
        return this.mapOrder(prior);
      }
      if (current.status !== 'PLACED' && current.status !== 'ACCEPTED') throw AppError.conflict('Order cannot be cancelled at this stage.', 'ORDER_NOT_CANCELLABLE');
      await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED', cancelledAt: this.now(), cancellationReason: reason ?? null, nextStatusAt: null } });
      await tx.orderStatusHistory.create({ data: { orderId, previousStatus: current.status, newStatus: 'CANCELLED' } });
      const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } } });
      return this.mapOrder(order);
    });
    publishOrderStatus(result.id, result.status);
    return result;
  }

  private mapOrder(order: Order & { items?: Array<{ id: string; dishId: string; dishName: string; quantity: number; unitPrice: Prisma.Decimal; subtotal: Prisma.Decimal }>; history?: Array<{ previousStatus: string | null; newStatus: string; createdAt: Date }> }) {
    return { id: order.id, restaurantId: order.restaurantId, status: order.status, totalAmount: order.totalAmount.toFixed(2), deliveryAddress: order.deliveryAddress, estimatedDeliveryAt: order.estimatedDeliveryAt.toISOString(), nextStatusAt: order.nextStatusAt?.toISOString() ?? null, cancellationReason: order.cancellationReason, cancelledAt: order.cancelledAt?.toISOString() ?? null, createdAt: order.createdAt.toISOString(), items: order.items?.map((item) => ({ id: item.id, dishId: item.dishId, name: item.dishName, quantity: item.quantity, unitPrice: item.unitPrice.toFixed(2), subtotal: item.subtotal.toFixed(2) })) ?? [], history: order.history?.map((event) => ({ previousStatus: event.previousStatus, newStatus: event.newStatus, createdAt: event.createdAt.toISOString() })) ?? [] };
  }
}
