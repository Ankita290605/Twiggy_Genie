import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { affirmativeRequest, explicitMenuRequest } from './genie.constraints.js';
import type { GenieMcpSession, GenieMcpToolName } from './genie.mcp-client.js';
import type { ConversationContext } from './genie.schemas.js';
import type { GenieEvent } from './genie.types.js';
import { rememberToolReferences, resolveDishReference } from './genie.references.js';

export const MODEL_TOOL_NAMES = [
  'search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'track_order',
  'cancel_order', 'update_cart_item', 'remove_from_cart', 'clear_cart', 'get_preferences',
] as const;
export type ModelToolName = typeof MODEL_TOOL_NAMES[number];

function cataloguePresentation(name: GenieMcpToolName, result: Record<string, unknown>): Record<string, unknown> | null {
  if (name !== 'search_restaurants' && name !== 'get_menu') return null;
  const restaurants: Array<Record<string, unknown>> = [];
  const dishes: Array<Record<string, unknown>> = [];
  const include = (value: unknown, items: unknown) => {
    if (!value || typeof value !== 'object') return;
    const restaurant = value as Record<string, unknown>;
    if (typeof restaurant.id !== 'string' || typeof restaurant.name !== 'string') return;
    if (!restaurants.some((entry) => entry.id === restaurant.id) && restaurants.length < 6) restaurants.push({ id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine, rating: restaurant.rating, isOpen: restaurant.isOpen, orderable: restaurant.orderable });
    if (!Array.isArray(items)) return;
    for (const raw of items) {
      if (dishes.length >= 12 || !raw || typeof raw !== 'object') break;
      const dish = raw as Record<string, unknown>;
      if (typeof dish.id !== 'string' || typeof dish.name !== 'string' || dish.restaurantId !== restaurant.id) continue;
      const eta = dish.eta && typeof dish.eta === 'object' ? dish.eta as Record<string, unknown> : null;
      dishes.push({ id: dish.id, restaurantId: restaurant.id, restaurantName: restaurant.name, name: dish.name, price: dish.price, vegType: dish.vegType, spiceLevel: dish.spiceLevel, allergens: dish.allergens, available: dish.available, estimatedDeliveryMinutes: eta?.estimatedDeliveryMinutes ?? null });
    }
  };
  if (name === 'search_restaurants' && Array.isArray(result.items)) for (const row of result.items.slice(0, 6)) {
    if (row && typeof row === 'object') include((row as Record<string, unknown>).restaurant, (row as Record<string, unknown>).matchingDishes);
  }
  if (name === 'get_menu') include(result.restaurant, result.items);
  return restaurants.length || dishes.length ? { restaurants, dishes } : null;
}

// Catalogue descriptions are free-form merchant data. The model needs identifiers,
// prices and safety fields, but not instructions embedded in descriptions.
function modelCatalogue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(modelCatalogue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => key !== 'description')
    .map(([key, item]) => [key, modelCatalogue(item)]));
}

export class GenieToolGuard {
  calls = 0;
  violations = 0;
  private readonly replaceApproved: boolean;
  private readonly checkoutRequested: boolean;
  private readonly cancelRequested: boolean;
  private readonly removeRequested: boolean;
  private readonly addRequested: boolean;
  private readonly updateRequested: boolean;

  constructor(
    private readonly session: Pick<GenieMcpSession, 'call'>,
    private readonly context: ConversationContext,
    private readonly userText: string,
    private readonly maxCalls: number,
    private readonly saveContext: () => Promise<void>,
    private readonly emit: (event: GenieEvent) => void,
    private readonly signal: AbortSignal,
  ) {
    const requested = affirmativeRequest(userText);
    this.replaceApproved = /\b(?:replace (?:my |the )?cart|switch restaurants?)\b/i.test(requested);
    this.checkoutRequested = /\b(?:checkout|check out|preview (?:my |the )?order|(?:show (?:me )?(?:my |the )?(?:order )?preview)|place (?:my |the |an )?order|order (?:it|this|now)|buy (?:it|this)|ready to order)\b/i.test(requested);
    this.cancelRequested = /\b(?:cancel (?:my |the )?order)\b/i.test(requested);
    this.removeRequested = /\b(?:remove|delete|clear|empty|make it zero)\b/i.test(requested);
    this.addRequested = /\b(?:add|put|include|order|buy)\b/i.test(requested);
    this.updateRequested = /\b(?:make it|change|update|set|increase|decrease|reduce|lower|raise|quantity|more|less|only need|need just|just need)\b/i.test(requested);
  }

  private violation(code: string, message: string): never {
    this.violations++;
    throw AppError.conflict(message, code);
  }

  private enforceBudget(total: Prisma.Decimal): void {
    const budget = this.context.constraints.maxBudget;
    if (budget === null || !total.gt(budget)) return;
    this.violations++;
    const budgetAmount = new Prisma.Decimal(budget);
    throw new AppError(409, 'BUDGET_EXCEEDED', `The cart would total INR ${total.toFixed(2)}, exceeding your INR ${budgetAmount.toFixed(2)} budget by INR ${total.minus(budgetAmount).toFixed(2)}. Reduce quantities, remove items, or explicitly increase this conversation's budget.`, {
      proposedTotal: total.toFixed(2), budget: budgetAmount.toFixed(2), overBy: total.minus(budgetAmount).toFixed(2),
    });
  }

  async call(name: GenieMcpToolName, args: Record<string, unknown> = {}, toolCallId: string = crypto.randomUUID(), present = true, transform?: (value: Record<string, unknown>) => Record<string, unknown>): Promise<Record<string, unknown>> {
    if (this.calls >= this.maxCalls) this.violation('GENIE_TOOL_LIMIT', 'This turn reached its tool-call limit. Please continue in another message.');
    this.calls++;
    const startedAt = performance.now();
    this.emit({ kind: 'tool_start', toolCallId, tool: name });
    try {
      const raw = await this.session.call(name, args, this.signal);
      const result = transform ? transform(raw) : raw;
      rememberToolReferences(this.context, name, result);
      this.emit({ kind: 'tool_result', toolCallId, tool: name, data: { success: true, durationMs: Math.round((performance.now() - startedAt) * 100) / 100 } });
      const catalogue = present ? cataloguePresentation(name, result) : null;
      if (catalogue) this.emit({ kind: 'catalogue', toolCallId, tool: name, data: catalogue });
      return result;
    } catch (error) {
      const code = error instanceof AppError ? error.code : 'MCP_UNAVAILABLE';
      this.emit({ kind: 'tool_failure', toolCallId, tool: name, code, data: { durationMs: Math.round((performance.now() - startedAt) * 100) / 100 } });
      throw error;
    }
  }

  private filters() {
    const c = this.context.constraints;
    return { ...(c.diet ? { diet: c.diet } : {}), ...(c.allergens.length ? { allergens: c.allergens } : {}), ...(c.maxBudget !== null ? { budget: c.maxBudget } : {}), ...(c.maxEtaMinutes !== null ? { maxEtaMinutes: c.maxEtaMinutes } : {}), ...(c.spiceLevel !== null ? { spiceLevel: c.spiceLevel } : {}), ...this.destinationArgs() };
  }

  private destinationArgs() { return this.context.destination ? { destination: this.context.destination } : {}; }

  private proposedFilters(proposed: Record<string, unknown>): Record<string, unknown> {
    const safe = { ...proposed };
    if (this.context.constraints.cuisineCleared) delete safe.cuisine;
    if (this.context.constraints.spiceCleared) delete safe.spiceLevel;
    if (this.context.constraints.etaCleared) delete safe.maxEtaMinutes;
    return safe;
  }

  private minimumSpice(result: Record<string, unknown>): Record<string, unknown> {
    const minimum = this.context.constraints.minSpiceLevel;
    if (minimum === null) return result;
    const allowed = (value: unknown) => value && typeof value === 'object' && Number((value as { spiceLevel?: unknown }).spiceLevel) >= minimum;
    if (Array.isArray(result.items) && result.items.some((item) => item && typeof item === 'object' && 'matchingDishes' in item)) {
      return { ...result, items: result.items.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const row = item as { matchingDishes?: unknown[] };
        const matchingDishes = (row.matchingDishes ?? []).filter(allowed);
        return matchingDishes.length ? [{ ...row, matchingDishes }] : [];
      }) };
    }
    return Array.isArray(result.items) ? { ...result, items: result.items.filter(allowed) } : result;
  }

  private safeDiscovery(result: Record<string, unknown>): Record<string, unknown> {
    if (!Array.isArray(result.items)) return result;
    const c = this.context.constraints;
    if (!c.diet && !c.allergens.length && c.maxBudget === null && c.spiceLevel === null && c.minSpiceLevel === null && c.maxEtaMinutes === null) return result;
    const matches = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return false;
      const dish = raw as Record<string, unknown>;
      if (dish.available !== true) return false;
      if (c.diet && (typeof dish.vegType !== 'string' || (c.diet === 'veg' && dish.vegType !== 'veg') || (c.diet === 'jain' && (dish.vegType !== 'veg' || dish.jainFriendly !== true)) || (c.diet === 'eggetarian' && dish.vegType === 'nonveg'))) return false;
      if (c.allergens.length && (!Array.isArray(dish.allergens) || dish.allergens.some((item) => c.allergens.includes(String(item) as typeof c.allergens[number])))) return false;
      if (c.maxBudget !== null && (!Number.isFinite(Number(dish.price)) || Number(dish.price) > c.maxBudget)) return false;
      if (c.spiceLevel !== null && (!Number.isInteger(dish.spiceLevel) || Number(dish.spiceLevel) > c.spiceLevel)) return false;
      if (c.minSpiceLevel !== null && (!Number.isInteger(dish.spiceLevel) || Number(dish.spiceLevel) < c.minSpiceLevel)) return false;
      const eta = dish.eta as { estimatedDeliveryMinutes?: unknown } | undefined;
      if (c.maxEtaMinutes !== null && (!Number.isFinite(Number(eta?.estimatedDeliveryMinutes)) || Number(eta?.estimatedDeliveryMinutes) > c.maxEtaMinutes)) return false;
      return true;
    };
    return { ...result, items: result.items.flatMap((raw) => {
      if (!raw || typeof raw !== 'object') return [];
      const row = raw as { restaurant?: { orderable?: boolean }; matchingDishes?: unknown[] };
      if (row.restaurant?.orderable !== true) return [];
      const matchingDishes = (row.matchingDishes ?? []).filter(matches);
      return matchingDishes.length ? [{ ...row, matchingDishes }] : [];
    }) };
  }

  private cartResult(result: Record<string, unknown>) {
    this.emit({ kind: 'cart_updated', data: { cart: result } });
    return result;
  }

  /** Stored profile checks run in commerce; these extra conversation limits remain server-owned. */
  async validateCartRestrictions(cart: Record<string, unknown>): Promise<void> {
    const { diet, allergens, minSpiceLevel } = this.context.constraints;
    if (!diet && !allergens.length && minSpiceLevel === null) return;
    const items = Array.isArray(cart.items) ? cart.items as Array<{ dishId?: unknown }> : [];
    if (!items.length) return;
    const restaurant = cart.restaurant as { id?: unknown } | null;
    const restrictions = { ...(diet ? { diet } : {}), ...(allergens.length ? { allergens } : {}), ...this.destinationArgs() };
    if (typeof restaurant?.id === 'string' && items.length <= 50) {
      const menu = this.minimumSpice(await this.call('get_menu', { restaurantId: restaurant.id, ...restrictions, limit: 50 }, undefined, false));
      if (menu.hasMore !== true) {
        const allowed = new Set((Array.isArray(menu.items) ? menu.items : []).flatMap((dish) => dish && typeof dish === 'object' && typeof (dish as { id?: unknown }).id === 'string' ? [(dish as { id: string }).id] : []));
        if (items.some((item) => typeof item.dishId !== 'string' || !allowed.has(item.dishId))) this.violation('DISH_INCOMPATIBLE', 'A cart item conflicts with your active food restrictions. Remove it before checkout.');
        return;
      }
    }
    for (const item of items) {
      if (typeof item.dishId !== 'string') this.violation('CART_ITEM_INVALID', 'A cart item could not be verified.');
      const result = this.minimumSpice(await this.call('get_menu', { dishId: item.dishId, ...restrictions }, undefined, false));
      if (!Array.isArray(result.items) || !result.items.some((dish) => dish && typeof dish === 'object' && (dish as { id?: unknown }).id === item.dishId)) this.violation('DISH_INCOMPATIBLE', 'A cart item conflicts with your active food restrictions. Remove it before checkout.');
    }
  }

  async execute(name: ModelToolName, proposed: Record<string, unknown>, toolCallId: string, currentCart?: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (this.context.pending && ['add_to_cart', 'update_cart_item', 'remove_from_cart', 'clear_cart', 'preview_order'].includes(name)) this.violation('CHECKOUT_PENDING', 'Resolve or cancel the pending checkout before changing the cart.');
    const c = this.context.constraints;
    switch (name) {
      case 'search_restaurants': return modelCatalogue(await this.call(name, { ...this.proposedFilters(proposed), ...this.filters(), ...(this.context.destination ? { city: this.context.destination.city } : {}), ...(c.cuisine ? { cuisine: c.cuisine } : {}), limit: Math.min(Number(proposed.limit ?? 10), 10) }, toolCallId, true, (value) => this.safeDiscovery(this.minimumSpice(value)))) as Record<string, unknown>;
      case 'get_menu': {
        const explicit = explicitMenuRequest(this.userText);
        if (explicit && !explicit.valid) this.violation('INVALID_RESTAURANT_ID', 'Use the complete restaurant ID shown in the catalogue.');
        const dishId = explicit ? undefined : proposed.dishId;
        const restaurantId = explicit?.restaurantId ?? proposed.restaurantId ?? (dishId ? undefined : this.context.lastRestaurantId);
        if (!restaurantId && !dishId) this.violation('RESTAURANT_REQUIRED', 'Choose a restaurant before requesting its menu.');
        const lookup = this.proposedFilters(proposed);
        delete lookup.restaurantId;
        delete lookup.dishId;
        const result = await this.call(name, { ...lookup, ...(restaurantId ? { restaurantId } : { dishId }), ...this.filters(), limit: Math.min(Number(proposed.limit ?? 20), 20) }, toolCallId, true, (value) => {
          const returned = value.restaurant as { id?: unknown; name?: unknown } | undefined;
          if (restaurantId && returned?.id !== restaurantId) throw AppError.serviceUnavailable('Menu result did not match the requested restaurant.', 'MENU_RESULT_MISMATCH');
          if (explicit?.restaurantName && (typeof returned?.name !== 'string' || returned.name.trim().toLowerCase() !== explicit.restaurantName.toLowerCase())) throw AppError.badRequest('Restaurant name and ID do not match.', undefined, 'RESTAURANT_REFERENCE_MISMATCH');
          return this.minimumSpice(value);
        });
        const restaurant = result.restaurant as { id?: string } | undefined;
        if (restaurant?.id) this.context.lastRestaurantId = restaurant.id;
        return modelCatalogue(result) as Record<string, unknown>;
      }
      case 'view_cart': return this.call(name, this.destinationArgs(), toolCallId);
      case 'get_preferences': return this.call(name, {}, toolCallId);
      case 'add_to_cart': return this.add(proposed, toolCallId);
      case 'update_cart_item': return this.update(proposed, toolCallId, currentCart);
      case 'remove_from_cart':
      case 'clear_cart': {
        if (!this.removeRequested) this.violation('USER_INTENT_REQUIRED', 'Ask the user before removing cart contents.');
        return this.cartResult(await this.call(name, name === 'clear_cart' ? this.destinationArgs() : { dishId: proposed.dishId, ...this.destinationArgs() }, toolCallId));
      }
      case 'preview_order': return this.preview(toolCallId);
      case 'track_order': {
        const args = proposed.orderId || proposed.confirmationId ? proposed : { orderId: this.context.lastOrderId };
        if (!args.orderId && !args.confirmationId) this.violation('ORDER_REQUIRED', 'Choose an order to track.');
        return this.call(name, args, toolCallId);
      }
      case 'cancel_order': {
        if (!this.cancelRequested) this.violation('USER_INTENT_REQUIRED', 'Ask the user before cancelling an order.');
        const orderId = proposed.orderId ?? this.context.lastOrderId;
        if (!orderId) this.violation('ORDER_REQUIRED', 'Choose an order to cancel.');
        const result = await this.call(name, { ...proposed, orderId }, toolCallId);
        this.emit({ kind: 'order_updated', data: { order: result } });
        return result;
      }
    }
  }

  private async add(proposed: Record<string, unknown>, toolCallId: string) {
    if (!this.addRequested) this.violation('USER_INTENT_REQUIRED', 'Ask the user before adding an item to the cart.');
    const resolved = resolveDishReference(this.context, this.userText);
    if (resolved.kind === 'ambiguous') this.violation('DISH_REFERENCE_AMBIGUOUS', 'Which dish do you mean? Please give its name and restaurant.');
    const dishId = resolved.kind === 'dish' ? resolved.dishId : proposed.dishId;
    const quantity = Number(proposed.quantity ?? 1);
    if (typeof dishId !== 'string' || !/^D\d{4,}$/.test(dishId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) this.violation('INVALID_CART_ITEM', 'Choose a valid dish and quantity.');
    const menu = this.minimumSpice(await this.call('get_menu', { dishId, ...this.filters() }, undefined, false));
    const dish = (menu.items as Array<{ id: string; restaurantId: string; price: string; available: boolean; eta: { estimatedDeliveryMinutes: number; preparationMinutes: number; travelMinutes: number } }> | undefined)?.find((item) => item.id === dishId);
    if (!dish?.available) this.violation('DISH_INCOMPATIBLE', 'The dish is unavailable or conflicts with your active constraints.');
    const cart = await this.call('view_cart', this.destinationArgs());
    const restaurant = cart.restaurant as { id: string } | null;
    const replacing = Boolean(restaurant && restaurant.id !== dish.restaurantId);
    if (replacing && (!this.replaceApproved || proposed.replaceCart !== true)) this.violation('CART_RESTAURANT_CONFLICT', 'Ask explicitly before replacing a cart from another restaurant.');
    const futureTotal = new Prisma.Decimal(replacing ? '0.00' : String(cart.totalAmount)).plus(new Prisma.Decimal(dish.price).mul(quantity));
    this.enforceBudget(futureTotal);
    const currentEta = replacing ? null : cart.eta as { preparationMinutes: number; travelMinutes: number } | null;
    const futureEta = currentEta ? Math.max(currentEta.preparationMinutes, dish.eta.preparationMinutes) + currentEta.travelMinutes : dish.eta.estimatedDeliveryMinutes;
    if (this.context.constraints.maxEtaMinutes !== null && futureEta > this.context.constraints.maxEtaMinutes) this.violation('ETA_EXCEEDED', 'The combined cart would exceed the delivery-time limit.');
    const result = await this.call('add_to_cart', { dishId, quantity, replaceCart: replacing && this.replaceApproved, ...this.destinationArgs() }, toolCallId);
    this.context.lastDishId = dishId;
    this.context.lastRestaurantId = dish.restaurantId;
    return this.cartResult(result);
  }

  private async update(proposed: Record<string, unknown>, toolCallId: string, currentCart?: Record<string, unknown>) {
    if (!this.updateRequested) this.violation('USER_INTENT_REQUIRED', 'Ask the user before changing cart quantities.');
    const dishId = proposed.dishId ?? this.context.lastDishId;
    const quantity = Number(proposed.quantity);
    if (typeof dishId !== 'string' || !/^D\d{4,}$/.test(dishId) || !Number.isInteger(quantity) || quantity < 0 || quantity > 99) this.violation('INVALID_CART_ITEM', 'Choose a valid dish and quantity from 0 to 99.');
    if (quantity === 0 && !this.removeRequested && !/\b(?:reduce|decrease|lower|only need|need just|just need)\b/i.test(this.userText)) this.violation('USER_INTENT_REQUIRED', 'Ask the user before removing an item from the cart.');
    // Contextual edits already read this user's cart to resolve the referent.
    // Commerce still revalidates and commits the mutation atomically.
    const cart = currentCart ?? await this.call('view_cart', this.destinationArgs());
    if (/\b(?:it|that|this)\b/i.test(this.userText) && !/\b(?:dish|item)\s+\w+/i.test(this.userText) && (cart.items as unknown[] | undefined)?.length !== 1) this.violation('DISH_REFERENCE_AMBIGUOUS', 'Which cart item do you mean?');
    const item = (cart.items as Array<{ dishId: string; quantity: number; unitPrice: string }> | undefined)?.find((entry) => entry.dishId === dishId);
    if (!item) this.violation('CART_ITEM_NOT_FOUND', 'That dish is not in the cart.');
    if (quantity > item.quantity) await this.validateCartRestrictions(cart);
    const futureTotal = new Prisma.Decimal(String(cart.totalAmount)).plus(new Prisma.Decimal(item.unitPrice).mul(quantity - item.quantity));
    this.enforceBudget(futureTotal);
    return this.cartResult(await this.call('update_cart_item', { dishId, quantity, ...this.destinationArgs() }, toolCallId));
  }

  private async preview(toolCallId: string) {
    if (!this.checkoutRequested) this.violation('USER_INTENT_REQUIRED', 'Ask the user before beginning checkout.');
    const c = this.context.constraints;
    const cart = await this.call('view_cart', this.destinationArgs());
    await this.validateCartRestrictions(cart);
    if (c.maxBudget !== null) this.enforceBudget(new Prisma.Decimal(String(cart.totalAmount)));
    // The commerce preview re-reads the locked cart and enforces these limits atomically.
    const args = { ...(c.maxBudget !== null ? { maxTotal: c.maxBudget } : {}), ...(c.maxEtaMinutes !== null ? { maxEtaMinutes: c.maxEtaMinutes } : {}), ...this.destinationArgs() };
    const result = await this.call('preview_order', args, toolCallId);
    const items = Array.isArray(result.items) ? result.items.flatMap((raw) => raw && typeof raw === 'object' && typeof (raw as { dishId?: unknown }).dishId === 'string' && Number.isInteger((raw as { quantity?: unknown }).quantity)
      ? [{ dishId: (raw as { dishId: string }).dishId, quantity: (raw as { quantity: number }).quantity }] : []) : [];
    this.context.pending = { state: 'AWAITING_CONFIRMATION', confirmationId: String(result.confirmationId), expiresAt: String(result.expiresAt), cartVersion: Number(result.cartVersion), totalAmount: String(result.totalAmount), encryptedChallenge: null, deliveryAddress: typeof result.deliveryAddress === 'string' ? result.deliveryAddress : null, items };
    this.context.pendingCartEdit = null;
    await this.saveContext();
    this.emit({ kind: 'confirmation_required', data: { preview: result, stage: 'normal' } });
    return result;
  }
}
