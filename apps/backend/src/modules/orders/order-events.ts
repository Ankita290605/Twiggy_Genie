import type { OrderStatus } from '@prisma/client';
import { logger } from '../../config/logger.js';

type Listener = (status: OrderStatus) => void;
const listeners = new Map<string, Set<Listener>>();
const MAX_SUBSCRIPTIONS = 200;
let subscriptionCount = 0;

export function publishOrderStatus(orderId: string, status: OrderStatus): void {
  logger.debug('Order status published', { status, subscribers: listeners.get(orderId)?.size ?? 0 });
  for (const listener of listeners.get(orderId) ?? []) listener(status);
}

export function subscribeOrderStatus(orderId: string, listener: Listener): (() => void) | null {
  if (subscriptionCount >= MAX_SUBSCRIPTIONS) return null;
  const set = listeners.get(orderId) ?? new Set<Listener>();
  set.add(listener); listeners.set(orderId, set); subscriptionCount++;
  logger.debug('Order status subscribed', { subscriptions: subscriptionCount });
  return () => { if (!set.delete(listener)) return; subscriptionCount--; if (!set.size) listeners.delete(orderId); };
}
