import { Prisma, type Cart, type PrismaClient, type UserProfile } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { EtaService } from '../commerce/eta.service.js';
import { profileAtDestination, type DestinationOverride } from '../commerce/destination.js';
import { assertDishSafe, dishIssues, getCommerceProfile } from '../commerce/safety.js';
import type { AddCartItemInput } from './cart.schemas.js';

export type Tx = Prisma.TransactionClient;
const cartSummaryInclude = { restaurant: true, items: { include: { dish: true }, orderBy: { dishId: 'asc' } } } as const;
type LoadedCart = Prisma.CartGetPayload<{ include: typeof cartSummaryInclude }>;

export async function ensureCart(prisma: PrismaClient, userId: string): Promise<Cart> {
  const existing = await prisma.cart.findUnique({ where: { userId } });
  if (existing) return existing;
  try { return await prisma.cart.create({ data: { userId, version: 0 } }); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const winner = await prisma.cart.findUnique({ where: { userId } });
      if (winner) return winner;
    }
    throw error;
  }
}

export async function withLockedCart<T>(prisma: PrismaClient, userId: string, work: (tx: Tx, cart: Cart) => Promise<T>): Promise<T> {
  await ensureCart(prisma, userId);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Cart[]>`SELECT id, user_id AS "userId", restaurant_id AS "restaurantId", version, created_at AS "createdAt", updated_at AS "updatedAt" FROM public.carts WHERE user_id = ${userId}::uuid FOR UPDATE`;
        const cart = rows[0];
        if (!cart) throw AppError.notFound('Cart not found.', 'CART_NOT_FOUND');
        return work(tx, cart);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 20000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 2) continue;
      throw error;
    }
  }
  throw AppError.conflict('Cart changed concurrently.', 'CART_CONCURRENT_CHANGE');
}

export class CartService {
  constructor(private readonly prisma: PrismaClient, private readonly eta: EtaService) {}

  async get(userId: string, destination?: DestinationOverride) {
    const [profile, cart] = await Promise.all([
      getCommerceProfile(this.prisma, userId),
      this.prisma.cart.findUnique({ where: { userId }, include: cartSummaryInclude }),
    ]);
    return this.summary(this.prisma, userId, cart?.id ?? null, profile, cart ?? undefined, destination);
  }

  async summary(db: PrismaClient | Tx, userId: string, cartId: string | null, knownProfile?: UserProfile, knownCart?: LoadedCart, destination?: DestinationOverride) {
    const profile = knownProfile ?? await getCommerceProfile(db, userId);
    const location = profileAtDestination(profile, destination);
    const locationView = destination ? { deliveryAddress: destination.deliveryAddress, destinationApproximate: true } : {};
    if (!cartId) return { id: null, version: 0, restaurant: null, items: [], totalAmount: '0.00', eta: null, issues: [] as string[], defaultBudget: profile.defaultBudget?.toFixed(2) ?? null, ...locationView };
    const cart = knownCart ?? await db.cart.findUnique({ where: { id: cartId }, include: cartSummaryInclude });
    if (!cart || cart.userId !== userId) throw AppError.notFound('Cart not found.', 'CART_NOT_FOUND');
    const issues = new Set<string>();
    let total = new Prisma.Decimal(0);
    let maxPrep = 0;
    const items = cart.items.map((item) => {
      const itemIssues = dishIssues(item.dish, profile);
      for (const issue of itemIssues) issues.add(issue);
      const subtotal = item.dish.price.mul(item.quantity);
      total = total.add(subtotal);
      maxPrep = Math.max(maxPrep, item.dish.prepMinutes);
      return { id: item.id, dishId: item.dishId, name: item.dish.name, quantity: item.quantity, unitPrice: item.dish.price.toFixed(2), subtotal: subtotal.toFixed(2), issues: itemIssues };
    });
    if (cart.items.length > 0 && !cart.restaurant) issues.add('RESTAURANT_MISSING');
    if (cart.restaurant && !cart.restaurant.isOpen) issues.add('RESTAURANT_CLOSED');
    const eta = cart.restaurant && items.length > 0 ? this.eta.calculate(location, cart.restaurant, maxPrep) : null;
    return { id: cart.id, version: cart.version, restaurant: cart.restaurant ? { id: cart.restaurant.id, name: cart.restaurant.name, city: cart.restaurant.city, isOpen: cart.restaurant.isOpen } : null, items, totalAmount: total.toFixed(2), eta, issues: [...issues], defaultBudget: profile.defaultBudget?.toFixed(2) ?? null, ...locationView };
  }

  async add(userId: string, input: AddCartItemInput, destination?: DestinationOverride) {
    return withLockedCart(this.prisma, userId, async (tx, cart) => {
      const [profile, dish] = await Promise.all([getCommerceProfile(tx, userId), tx.dish.findUnique({ where: { id: input.dishId }, include: { restaurant: true } })]);
      if (!dish) throw AppError.notFound('Dish not found.', 'DISH_NOT_FOUND');
      if (!dish.restaurant.isOpen) throw AppError.conflict('Restaurant is closed.', 'RESTAURANT_CLOSED');
      assertDishSafe(dish, profile);
      if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && !input.replaceCart) throw new AppError(409, 'CART_RESTAURANT_CONFLICT', 'Cart belongs to another restaurant. Set replaceCart=true to replace it.', { currentRestaurantId: cart.restaurantId, requestedRestaurantId: dish.restaurantId });
      if (cart.restaurantId && cart.restaurantId !== dish.restaurantId) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      const item = await tx.cartItem.upsert({ where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } }, create: { cartId: cart.id, dishId: dish.id, quantity: input.quantity }, update: { quantity: { increment: input.quantity } } });
      if (item.quantity > 99) throw AppError.badRequest('Quantity exceeds 99.', undefined, 'INVALID_QUANTITY');
      const updated = await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: dish.restaurantId, version: { increment: 1 } }, include: cartSummaryInclude });
      return this.summary(tx, userId, cart.id, profile, updated, destination);
    });
  }

  async setQuantity(userId: string, dishId: string, quantity: number, destination?: DestinationOverride) {
    return withLockedCart(this.prisma, userId, async (tx, cart) => {
      const existing = await tx.cartItem.findUnique({ where: { cartId_dishId: { cartId: cart.id, dishId } }, include: { dish: { include: { restaurant: true } } } });
      if (!existing) throw AppError.notFound('Cart item not found.', 'CART_ITEM_NOT_FOUND');
      const profile = await getCommerceProfile(tx, userId);
      if (quantity > 0) {
        const dish = existing.dish;
        if (!dish.restaurant.isOpen) throw AppError.conflict('Restaurant is closed.', 'RESTAURANT_CLOSED');
        assertDishSafe(dish, profile);
      }
      if (quantity === 0) await tx.cartItem.delete({ where: { id: existing.id } });
      else if (quantity !== existing.quantity) await tx.cartItem.update({ where: { id: existing.id }, data: { quantity } });
      let updated: LoadedCart | undefined;
      if (quantity !== existing.quantity) {
        const hasItems = quantity > 0 || (await tx.cartItem.count({ where: { cartId: cart.id } })) > 0;
        const restaurantId = hasItems ? cart.restaurantId : null;
        updated = await tx.cart.update({ where: { id: cart.id }, data: { restaurantId, version: { increment: 1 } }, include: cartSummaryInclude });
      }
      return this.summary(tx, userId, cart.id, profile, updated, destination);
    });
  }

  async remove(userId: string, dishId: string, destination?: DestinationOverride) {
    return withLockedCart(this.prisma, userId, async (tx, cart) => {
      const removed = await tx.cartItem.deleteMany({ where: { cartId: cart.id, dishId } });
      if (removed.count) {
        const remaining = await tx.cartItem.count({ where: { cartId: cart.id } });
        await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: remaining ? cart.restaurantId : null, version: { increment: 1 } } });
      }
      return this.summary(tx, userId, cart.id, undefined, undefined, destination);
    });
  }

  async clear(userId: string, destination?: DestinationOverride) {
    return withLockedCart(this.prisma, userId, async (tx, cart) => {
      const removed = await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      if (removed.count || cart.restaurantId) await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: null, version: { increment: 1 } } });
      return this.summary(tx, userId, cart.id, undefined, undefined, destination);
    });
  }
}
