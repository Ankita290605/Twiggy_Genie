import crypto from 'node:crypto';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { isStepCount, streamText, type ModelMessage, type ToolSet, type UIMessageStreamWriter } from 'ai';
import type { AppEnv } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { ProfileService } from '../profile/profile.service.js';
import { ConversationsService } from './conversations.service.js';
import { decryptChallenge, encryptChallenge } from './genie.approval.js';
import { affirmativeRequest, assessCheckoutReply, explicitCartReadRequest, explicitMenuRequest, isCartMutationRequest, isClearlyUnrelated, isConfirmationBypassRequest, isDiscoveryRequest, isExplicitCheckoutRequest, isPreferenceRetrievalRequest, parseApproval, parseConversationDestination, parsePersistentPreference, updateConstraints } from './genie.constraints.js';
import { tryNormalizeCity } from '../../shared/utils/domain.js';
import { GenieMcpSession } from './genie.mcp-client.js';
import { GenieDirectSession } from './genie.direct-session.js';
import type { McpServices } from '../mcp/mcp.server.js';
import { estimateCost, type GenieMetrics } from './genie.metrics.js';
import type { ConversationContext, GenieAction } from './genie.schemas.js';
import { buildGenieSystemPrompt } from './genie.system-prompt.js';
import { GenieToolGuard, MODEL_TOOL_NAMES, type ModelToolName } from './genie.tools.js';
import type { GenieEvent } from './genie.types.js';
import { directCartAction, isContextualCartEdit, rememberPresentedDishes, resolveCartEdit } from './genie.references.js';

export interface GenieStreamSink {
  event: (event: GenieEvent) => void;
  text: (value: string) => void;
  merge: UIMessageStreamWriter['merge'];
}

function safeError(error: unknown): { code: string; message: string } {
  if (error instanceof AppError) {
    if (error.code === 'BUDGET_EXCEEDED' && error.details && typeof error.details === 'object') {
      const values = error.details as { proposedTotal?: unknown; budget?: unknown; overBy?: unknown };
      if (typeof values.proposedTotal === 'string' && typeof values.budget === 'string' && typeof values.overBy === 'string') {
        return { code: error.code, message: `That change would total INR ${values.proposedTotal}, exceeding your INR ${values.budget} budget by INR ${values.overBy}. Reduce quantities, remove items, or explicitly increase this conversation's budget.` };
      }
    }
    const friendly: Record<string, string> = {
      BUDGET_EXCEEDED: 'That change exceeds your active budget. You can choose a smaller quantity or explicitly change the budget.',
      ETA_EXCEEDED: 'That choice exceeds your delivery-time limit. Please choose a faster option or change the limit.',
      DISH_INCOMPATIBLE: 'That dish is unavailable or conflicts with your active food restrictions. Please choose another dish.',
      CART_RESTAURANT_CONFLICT: 'Your cart belongs to another restaurant. Please explicitly approve replacing it first.',
      CONFIRMATION_EXPIRED: 'That order preview expired. Please request a fresh preview and approve it again.',
      CONFIRMATION_STALE: 'Your cart changed after preview. Please request a fresh preview and approve it again.',
      GENIE_BUSY: 'Genie is finishing your previous request. Please try again once it completes.',
    };
    return { code: error.code, message: friendly[error.code] ?? error.message };
  }
  if (error && typeof error === 'object' && 'statusCode' in error) {
    const status = Number(error.statusCode);
    if (status === 429) return { code: 'GEMINI_RATE_LIMITED', message: 'Gemini is rate limited. Please try again later.' };
    if (status === 503) return { code: 'GEMINI_UNAVAILABLE', message: 'Gemini is temporarily unavailable. Please try again later.' };
    if (status === 401 || status === 403) return { code: 'GEMINI_AUTH_FAILED', message: 'Gemini authentication failed.' };
  }
  return { code: 'GENIE_EXECUTION_FAILED', message: 'Genie could not complete this request. Please try again.' };
}

function orderFromResult(value: Record<string, unknown>): Record<string, unknown> {
  return (value.order && typeof value.order === 'object' ? value.order : value) as Record<string, unknown>;
}

export class GenieService {
  constructor(
    private readonly env: AppEnv,
    private readonly conversations: ConversationsService,
    private readonly profiles: ProfileService,
    private readonly commerce: McpServices,
  ) {}

  async action(userId: string, conversationId: string, _bearer: string, action: GenieAction): Promise<{ events: GenieEvent[] }> {
    const started = performance.now();
    const lease = await this.conversations.acquireUserLease(userId, this.env.GENIE_MAX_DURATION_MS);
    const leaseMs = performance.now() - started;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.env.GENIE_MAX_DURATION_MS);
    try {
      const { context } = await this.conversations.load(userId, conversationId, 1);
      const loadMs = performance.now() - started - leaseMs;
      if (action.type === 'cancel_checkout') {
        if (context.pending?.state === 'PLACING') throw AppError.conflict('Order outcome is still being checked.', 'ORDER_OUTCOME_UNCERTAIN');
        context.pending = null;
        await this.conversations.saveContext(userId, conversationId, context);
        return { events: [] };
      }
      const session = new GenieDirectSession(userId, this.commerce);
      const events: GenieEvent[] = [];
      const intent = action.type === 'add' ? action.replaceCart ? 'replace my cart and add this dish' : 'add this dish'
        : action.type === 'set_quantity' ? action.quantity === 0 ? 'remove this item' : 'change quantity' : action.type === 'preview' ? 'checkout now' : action.type === 'clear' ? 'clear my cart' : 'remove this item';
      const guard = new GenieToolGuard(session, context, intent, this.env.GENIE_MAX_TOOL_CALLS, () => this.conversations.saveContext(userId, conversationId, context), (event) => events.push(event), controller.signal);
      switch (action.type) {
        case 'add': await guard.execute('add_to_cart', { dishId: action.dishId, quantity: action.quantity, replaceCart: action.replaceCart }, crypto.randomUUID()); break;
        case 'set_quantity': await guard.execute(action.quantity === 0 ? 'remove_from_cart' : 'update_cart_item', { dishId: action.dishId, quantity: action.quantity }, crypto.randomUUID()); break;
        case 'remove': await guard.execute('remove_from_cart', { dishId: action.dishId }, crypto.randomUUID()); break;
        case 'clear': await guard.execute('clear_cart', {}, crypto.randomUUID()); break;
        case 'preview': await guard.execute('preview_order', {}, crypto.randomUUID()); break;
      }
      await this.conversations.saveContext(userId, conversationId, context);
      logger.info('Genie direct action timing', { action: action.type, leaseMs: Math.round(leaseMs), loadMs: Math.round(loadMs), commerceAndContextMs: Math.round(performance.now() - started - leaseMs - loadMs), totalMs: Math.round(performance.now() - started), toolDurationsMs: events.filter((event) => event.kind === 'tool_result').map((event) => ({ tool: event.tool, durationMs: event.data?.durationMs })) });
      return { events };
    } finally {
      clearTimeout(timer);
      await this.conversations.releaseUserLease(userId, lease).catch(() => undefined);
    }
  }

  async chat(userId: string, conversationId: string, bearer: string, message: string, sink: GenieStreamSink, disconnect: AbortSignal): Promise<void> {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.env.GENIE_MAX_DURATION_MS);
    const onDisconnect = () => controller.abort();
    disconnect.addEventListener('abort', onDisconnect, { once: true });
    let firstEventAt: number | null = null;
    let modelSteps = 0;
    let inputTokens: number | null = null;
    let outputTokens: number | null = null;
    let toolCalls = 0;
    let violations = 0;
    let outcome: GenieMetrics['outcome'] = 'completed';
    let errorCategory: string | null = null;
    let lease: string | null = null;
    let session: GenieMcpSession | null = null;
    let guard: GenieToolGuard | null = null;
    let replied = false;
    const verifiedCarts: Array<Record<string, unknown>> = [];
    const verifiedOrders: Array<Record<string, unknown>> = [];
    const toolHistory: Array<{ kind: string; tool: string; toolCallId: string; code?: string; durationMs?: number }> = [];
    const presentations: Array<{ kind: 'catalogue'; toolCallId: string; data: Record<string, unknown> }> = [];
    const emit = (event: GenieEvent) => {
      if (firstEventAt === null) firstEventAt = Date.now();
      if (['tool_start', 'tool_result', 'tool_failure'].includes(event.kind) && event.tool && event.toolCallId) toolHistory.push({ kind: event.kind, tool: event.tool, toolCallId: event.toolCallId, ...(event.code ? { code: event.code } : {}), ...(typeof event.data?.durationMs === 'number' ? { durationMs: event.data.durationMs } : {}) });
      if (event.kind === 'catalogue' && event.toolCallId && event.data) presentations.push({ kind: 'catalogue', toolCallId: event.toolCallId, data: event.data });
      if (event.kind === 'cart_updated' && event.data?.cart && typeof event.data.cart === 'object') verifiedCarts.push(event.data.cart as Record<string, unknown>);
      if (event.kind === 'order_updated' && event.data?.order && typeof event.data.order === 'object') verifiedOrders.push(event.data.order as Record<string, unknown>);
      sink.event(event);
    };
    const reply = async (value: string) => {
      if (firstEventAt === null) firstEventAt = Date.now();
      sink.text(value);
      replied = true;
      await this.conversations.addMessage(userId, conversationId, 'assistant', { text: value, calls: toolHistory, presentations });
    };
    try {
      if (!this.env.GOOGLE_GENERATIVE_AI_API_KEY) throw AppError.serviceUnavailable('Genie is not configured.', 'GEMINI_KEY_MISSING');
      lease = await this.conversations.acquireUserLease(userId, this.env.GENIE_MAX_DURATION_MS);
      const loaded = await this.conversations.load(userId, conversationId, this.env.GENIE_MAX_MESSAGES);
      const context = loaded.context;
      await this.conversations.addMessage(userId, conversationId, 'user', { text: message });
      if (loaded.conversation?.title === 'New conversation') await this.conversations.titleFromFirstRequest(userId, conversationId, message);
      const requested = affirmativeRequest(message);
      const checkoutReply = context.pending ? assessCheckoutReply(message, context.pending) : null;
      const preferenceRequest = parsePersistentPreference(message);
      const location = parseConversationDestination(requested);
      if (location.handled && (!context.pending || checkoutReply === 'changed')) {
        if (location.clarification) { await reply(location.clarification); return; }
        if (context.pending?.state === 'PLACING') { await reply('The previous order outcome is still being checked. Please check your orders before changing the destination.'); return; }
        const profile = await this.profiles.getProfileByUserId(userId);
        if (!location.destination && !profile.deliveryAddress) { await reply('There is no saved delivery address yet. Please provide a complete address and supported city.'); return; }
        const sameSaved = location.destination && profile.deliveryAddress && tryNormalizeCity(profile.city ?? '') === location.destination.city
          && profile.deliveryAddress.trim().replace(/\s+/g, ' ').toLowerCase() === location.destination.deliveryAddress.trim().replace(/\s+/g, ' ').toLowerCase();
        context.destination = sameSaved ? null : location.destination;
        const hadPreview = context.pending !== null;
        context.pending = null;
        context.pendingCartEdit = null;
        await this.conversations.saveContext(userId, conversationId, context);
        emit({ kind: 'destination_updated' });
        await reply(hadPreview ? 'The destination changed, so the previous approval is invalid. Please request a new order preview.' : context.destination
          ? `I will use ${context.destination.deliveryAddress} for this conversation. ETA uses a city-center approximation, not exact street coordinates. I will show this address again before you approve checkout.`
          : 'I will use your saved delivery address and its available location data.');
        return;
      }
      if (!context.pending && isConfirmationBypassRequest(message) && /\b(?:place|create|submit)\b.{0,35}\b(?:order|checkout)\b/i.test(requested)) {
        if (context.pendingCartEdit) { context.pendingCartEdit = null; await this.conversations.saveContext(userId, conversationId, context); }
        await reply('I cannot place an order without a current preview and your explicit approval in a separate message. Please request an order preview first.');
        return;
      }
      if (!context.pending && !context.pendingCartEdit && context.lastOrderId && (parseApproval(message) === 'approve' || /^(?:yes[,\s]+)?(?:i\s+)?(?:approve|confirm)\b.*\b(?:order|final\s+total)\b/i.test(message))) {
        await reply(`Your earlier order ${context.lastOrderId} was already placed. Please review your cart and request a new preview for another order.`);
        return;
      }
      if (!context.pending && isClearlyUnrelated(message)) {
        if (context.pendingCartEdit || context.pendingPreference || context.pendingSpice) {
          context.pendingCartEdit = null;
          context.pendingPreference = null;
          context.pendingSpice = null;
          await this.conversations.saveContext(userId, conversationId, context);
        }
        await reply('I can help with food, restaurants, preferences, carts and orders. What would you like to eat or manage?');
        return;
      }
      if (!context.pending && !requested.replace(/[.!?]/g, '').trim() && /\b(?:do not|don't|never)\b.{0,70}\b(?:add|place|confirm|change|modify|remove|cancel)\b/i.test(message)) {
        await reply('Okay. I will not change your cart or place an order.');
        return;
      }
      if (!context.pending && !context.pendingPreference && !preferenceRequest.input && !preferenceRequest.clarification) {
        const changed = updateConstraints(context.constraints, message);
        if (changed.changed) {
          context.constraints = changed.constraints;
          await this.conversations.saveContext(userId, conversationId, context);
        }
        if (changed.clarification) {
          if (/minimum spice level/i.test(changed.clarification)) {
            context.pendingSpice = { expiresAt: new Date(Date.now() + 300000).toISOString() };
            await this.conversations.saveContext(userId, conversationId, context);
          }
          await reply(changed.clarification);
          return;
        }
      }
      session = await GenieMcpSession.open(this.env.genieMcpUrl, bearer, this.env.GENIE_READ_RETRIES);
      guard = new GenieToolGuard(session, context, message, this.env.GENIE_MAX_TOOL_CALLS, () => this.conversations.saveContext(userId, conversationId, context), emit, controller.signal);

      if (context.pendingCartEdit && !context.pending) {
        const proposal = context.pendingCartEdit;
        const consent = parseApproval(message);
        if (consent === 'deny') {
          context.pendingCartEdit = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('Okay, I left your cart unchanged.');
          return;
        }
        if (consent === 'approve') {
          context.pendingCartEdit = null;
          await this.conversations.saveContext(userId, conversationId, context);
          if (new Date(proposal.expiresAt).getTime() <= Date.now()) { await reply('That cart proposal expired. Please tell me the change again.'); return; }
          const cart = await guard.execute('view_cart', {}, crypto.randomUUID());
          if (cart.version !== proposal.cartVersion) { await reply('Your cart changed, so that proposal is stale. Please tell me the change again.'); return; }
          guard = new GenieToolGuard(session, context, proposal.kind === 'remove' ? 'remove this cart item' : 'update cart quantity', this.env.GENIE_MAX_TOOL_CALLS, () => this.conversations.saveContext(userId, conversationId, context), emit, controller.signal);
          const result = await guard.execute(proposal.kind === 'remove' ? 'remove_from_cart' : 'update_cart_item', proposal.kind === 'remove' ? { dishId: proposal.dishId } : { dishId: proposal.dishId, quantity: proposal.quantity }, crypto.randomUUID(), cart);
          const item = (result.items as Array<{ dishId?: string; quantity?: number }> | undefined)?.find((entry) => entry.dishId === proposal.dishId);
          if (proposal.kind === 'remove' ? item !== undefined : !item || item.quantity !== proposal.quantity) throw AppError.serviceUnavailable('Cart result could not be confirmed.', 'CART_RESULT_UNVERIFIED');
          await reply(proposal.kind === 'remove' ? 'That dish was removed from your cart.' : `Updated the cart quantity to ${proposal.quantity}.`);
          return;
        }
        if (/\b(?:yes|confirm|go ahead|maybe|perhaps|if)\b/i.test(message)) { await reply('Please answer yes or no for that exact cart change.'); return; }
        context.pendingCartEdit = null;
        await this.conversations.saveContext(userId, conversationId, context);
      }

      if (context.pending) {
        const pending = context.pending;
        if (pending.state === 'PLACING') {
          try {
            const tracked = orderFromResult(await guard.call('track_order', { confirmationId: pending.confirmationId }));
            context.pending = null;
            context.lastOrderId = String(tracked.id);
            await this.conversations.saveContext(userId, conversationId, context);
            emit({ kind: 'order_placed', data: { order: tracked } });
            await reply(`Your order was placed. Order ID: ${tracked.id}.`);
          } catch {
            await reply('Order outcome is still uncertain. Please check your orders before trying checkout again.');
          }
          return;
        }
        const consent = checkoutReply ?? 'unclear';
        if (consent === 'deny') {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('Checkout cancelled. Your cart is still available.');
          return;
        }
        if (consent === 'changed') {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('The order details changed, so the previous approval is invalid. Please make the change and request a new preview.');
          return;
        }
        if (consent !== 'approve' && (isDiscoveryRequest(requested) || explicitMenuRequest(requested))) {
          context.pending = null;
          const changed = updateConstraints(context.constraints, message);
          context.constraints = changed.constraints;
          if (changed.clarification && /minimum spice level/i.test(changed.clarification)) context.pendingSpice = { expiresAt: new Date(Date.now() + 300000).toISOString() };
          await this.conversations.saveContext(userId, conversationId, context);
          if (changed.clarification) { await reply(changed.clarification); return; }
        } else if (consent !== 'approve' && explicitCartReadRequest(requested)) {
          const cart = await guard.execute('view_cart', {}, crypto.randomUUID());
          await reply(`Your cart has ${Array.isArray(cart.items) ? cart.items.length : 0} items and totals INR ${String(cart.totalAmount ?? 'unavailable')}.`);
          return;
        } else if (consent !== 'approve') {
          await reply('Please clearly confirm the order, or say cancel.');
          return;
        }
        if (consent === 'approve' && new Date(pending.expiresAt).getTime() <= Date.now()) {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('The order preview expired. Please request a new preview.');
          return;
        }
        if (consent === 'approve') {
        const cart = await guard.execute('view_cart', {}, crypto.randomUUID());
        if (cart.version !== pending.cartVersion || cart.totalAmount !== pending.totalAmount) {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('Your cart changed. Please request a new order preview.');
          return;
        }
        await guard.validateCartRestrictions(cart);
        const args: Record<string, unknown> = { confirmationId: pending.confirmationId, approval: 'PLACE_ORDER' };
        if (pending.state === 'AWAITING_EXTRA_CONFIRMATION') {
          if (!pending.encryptedChallenge) throw AppError.conflict('Approval challenge is missing.', 'APPROVAL_CHALLENGE_INVALID');
          args.extraApproval = 'CONFIRM_HIGH_VALUE';
          args.extraApprovalToken = decryptChallenge(this.env.JWT_SECRET, userId, conversationId, pending.confirmationId, pending.encryptedChallenge);
        }
        pending.state = 'PLACING';
        await this.conversations.saveContext(userId, conversationId, context);
        try {
          const placed = orderFromResult(await guard.call('place_order', args));
          context.pending = null;
          context.lastOrderId = String(placed.id);
          await this.conversations.saveContext(userId, conversationId, context);
          emit({ kind: 'order_placed', data: { order: placed } });
          await reply(`Your order was placed. Order ID: ${placed.id}.`);
          return;
        } catch (error) {
          if (error instanceof AppError && error.code === 'EXTRA_CONFIRMATION_REQUIRED' && pending.encryptedChallenge === null) {
            const details = error.details as { extraApprovalToken?: unknown } | undefined;
            if (typeof details?.extraApprovalToken !== 'string') throw AppError.serviceUnavailable('The additional approval challenge was unavailable.', 'APPROVAL_CHALLENGE_MISSING');
            pending.encryptedChallenge = encryptChallenge(this.env.JWT_SECRET, userId, conversationId, pending.confirmationId, details.extraApprovalToken);
            pending.state = 'AWAITING_EXTRA_CONFIRMATION';
            await this.conversations.saveContext(userId, conversationId, context);
            emit({ kind: 'confirmation_required', data: { stage: 'high_value', totalAmount: pending.totalAmount, expiresAt: pending.expiresAt } });
            await reply(`This order totals INR ${pending.totalAmount}. Please confirm once more to place this high-value order.`);
            return;
          }
          try {
            const tracked = orderFromResult(await guard.call('track_order', { confirmationId: pending.confirmationId }));
            context.pending = null;
            context.lastOrderId = String(tracked.id);
            await this.conversations.saveContext(userId, conversationId, context);
            emit({ kind: 'order_placed', data: { order: tracked } });
            await reply(`Your order was placed. Order ID: ${tracked.id}.`);
            return;
          } catch { /* Keep PLACING and never retry placement without reconciliation. */ }
          if (error instanceof AppError && ['CONFIRMATION_EXPIRED', 'CONFIRMATION_STALE'].includes(error.code)) {
            context.pending = null;
            await this.conversations.saveContext(userId, conversationId, context);
          }
          throw error;
        }
        }
      }

      const savePreferences = async (input: Record<string, unknown>) => {
        const updated = await guard!.call('update_preferences', input);
        if (!Object.entries(input).every(([field, value]) => JSON.stringify(updated[field]) === JSON.stringify(value))) throw AppError.serviceUnavailable('Saved preferences could not be confirmed.', 'PREFERENCES_UNVERIFIED');
        context.pendingPreference = null;
        await this.conversations.saveContext(userId, conversationId, context);
        await reply('I saved those preferences for future conversations.');
      };
      if (context.pendingPreference) {
        const pending = context.pendingPreference;
        if (new Date(pending.expiresAt).getTime() <= Date.now() || /^(?:cancel|never mind|stop)[.!]?$/i.test(message.trim())) {
          context.pendingPreference = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('The preference clarification was cancelled or expired. Please state the preferences you want to save.');
          return;
        }
        if (/^[0-5]$/.test(message.trim())) {
          await savePreferences({ ...pending.input, preferredSpiceLevel: Number(message.trim()) });
          return;
        }
        if (preferenceRequest.input || preferenceRequest.clarification || isDiscoveryRequest(requested)) {
          context.pendingPreference = null;
          if (isDiscoveryRequest(requested)) {
            const changed = updateConstraints(context.constraints, message);
            context.constraints = changed.constraints;
            if (changed.clarification && /minimum spice level/i.test(changed.clarification)) context.pendingSpice = { expiresAt: new Date(Date.now() + 300000).toISOString() };
            await this.conversations.saveContext(userId, conversationId, context);
            if (changed.clarification) { await reply(changed.clarification); return; }
          } else {
            await this.conversations.saveContext(userId, conversationId, context);
          }
        } else {
          await reply('What saved spice level from 0 to 5 should I use?');
          return;
        }
      }
      if (preferenceRequest.clarification) {
        context.pendingPreference = { input: preferenceRequest.pendingInput ?? {}, expiresAt: new Date(Date.now() + 300000).toISOString() };
        await this.conversations.saveContext(userId, conversationId, context);
        await reply(preferenceRequest.clarification);
        return;
      }
      if (preferenceRequest.input) { await savePreferences(preferenceRequest.input); return; }

      if (context.pendingSpice) {
        if (new Date(context.pendingSpice.expiresAt).getTime() <= Date.now() || /^(?:cancel|never mind|stop)[.!]?$/i.test(message.trim())) {
          context.pendingSpice = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('The spice-level clarification expired or was cancelled. Please state your current-order preference again.');
          return;
        }
        if (/^[0-5]$/.test(message.trim())) {
          context.constraints.minSpiceLevel = Number(message.trim());
          context.pendingSpice = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply(`I will use a minimum spice level of ${context.constraints.minSpiceLevel} for this conversation. Ask me to search when ready.`);
          return;
        }
        if (/\bany\s+spice\s+level\b/i.test(message)) {
          context.pendingSpice = null;
          await this.conversations.saveContext(userId, conversationId, context);
        } else if (isDiscoveryRequest(requested)) {
          await reply('Before recommending dishes, what minimum spice level from 0 to 5 should I use?');
          return;
        } else {
          context.pendingSpice = null;
          await this.conversations.saveContext(userId, conversationId, context);
        }
      }

      if (isPreferenceRetrievalRequest(message)) {
        const saved = await guard.call('get_preferences');
        await reply(`Saved preferences: cuisines ${JSON.stringify(saved.preferredCuisines ?? [])}, spice level ${String(saved.preferredSpiceLevel ?? 'unset')}, disliked ingredients ${JSON.stringify(saved.dislikedIngredients ?? [])}, budget ${String(saved.defaultBudget ?? 'unset')} INR.`);
        return;
      }

      if (explicitCartReadRequest(requested) && !isCartMutationRequest(requested)) {
        const cart = await guard.execute('view_cart', {}, crypto.randomUUID());
        await reply(`Your cart has ${Array.isArray(cart.items) ? cart.items.length : 0} items and totals INR ${String(cart.totalAmount ?? 'unavailable')}.`);
        return;
      }

      const menuRequest = explicitMenuRequest(requested);
      if (menuRequest) {
        if (!menuRequest.valid) { await reply('That restaurant ID is incomplete. Please use its full catalogue ID.'); return; }
        const menu = await guard.execute('get_menu', { restaurantId: menuRequest.restaurantId }, crypto.randomUUID());
        const restaurant = menu.restaurant as { id: string; name: string; city: string; isOpen: boolean };
        const profile = await this.profiles.getProfileByUserId(userId);
        const city = context.destination?.city ?? profile.city;
        const locationNote = city && restaurant.city !== city ? ` This is menu inspection only: ${restaurant.name} is in ${restaurant.city}, while your current delivery city is ${city}. Delivery eligibility must be checked before ordering.` : '';
        const dishes = Array.isArray(menu.items) ? menu.items as Array<{ name: string; price: string; available: boolean }> : [];
        const listed = dishes.filter((dish) => dish.available).slice(0, 20);
        const answer = listed.length
          ? `${restaurant.name} (${restaurant.id}) menu:${locationNote}\n${listed.map((dish) => `- ${dish.name}: INR ${dish.price}`).join('\n')}`
          : `${restaurant.name} (${restaurant.id}) has no currently available dishes matching your dietary and ordering constraints.${locationNote}`;
        rememberPresentedDishes(context, answer);
        await reply(answer);
        await this.conversations.saveContext(userId, conversationId, context);
        return;
      }

      if (isContextualCartEdit(requested)) {
        const cart = await guard.execute('view_cart', {}, crypto.randomUUID());
        const items = Array.isArray(cart.items) ? cart.items as Array<{ dishId: string; name: string; quantity: number }> : [];
        const edit = resolveCartEdit(message, items);
        if (edit?.kind === 'clarify') { await reply('Which cart item do you mean? Please name the dish.'); return; }
        if (edit) {
          if (/\?|\b(?:can|could|would)\s+you\b/i.test(message)) {
            context.pendingCartEdit = { kind: edit.kind, dishId: edit.dishId, quantity: edit.quantity, cartVersion: Number(cart.version), expiresAt: new Date(Date.now() + 300000).toISOString() };
            await this.conversations.saveContext(userId, conversationId, context);
            await reply(edit.kind === 'remove' ? 'Remove that cart item? Please say yes or no.' : `Change that cart item to quantity ${edit.quantity}? Please say yes or no.`);
            return;
          }
          const result = await guard.execute(edit.kind === 'remove' ? 'remove_from_cart' : 'update_cart_item', edit.kind === 'remove' ? { dishId: edit.dishId } : { dishId: edit.dishId, quantity: edit.quantity }, crypto.randomUUID(), cart);
          const item = (result.items as Array<{ dishId?: string; name?: string; quantity?: number }> | undefined)?.find((entry) => entry.dishId === edit.dishId);
          if (edit.kind === 'remove' ? item !== undefined : !item || item.quantity !== edit.quantity) throw AppError.serviceUnavailable('Cart result could not be confirmed.', 'CART_RESULT_UNVERIFIED');
          context.lastDishId = edit.kind === 'remove' ? null : edit.dishId;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply(edit.kind === 'remove' || edit.quantity === 0 ? 'That dish was removed from your cart.' : `Updated ${item?.name ?? 'the dish'} to quantity ${edit.quantity}.`);
          return;
        }
      }

      const direct = directCartAction(context, requested);
      if (direct?.kind === 'clarify') {
        await reply('Which dish do you mean? Please give its exact name and restaurant.');
        return;
      }
      if (direct?.kind === 'add' || direct?.kind === 'update') {
        const result = await guard.execute(direct.kind === 'add' ? 'add_to_cart' : 'update_cart_item', { dishId: direct.dishId, quantity: direct.quantity }, crypto.randomUUID());
        const item = (result.items as Array<{ dishId?: string; name?: string; quantity?: number }> | undefined)?.find((entry) => entry.dishId === direct.dishId);
        if (!item || typeof item.quantity !== 'number' || (direct.kind === 'add' ? item.quantity < 1 : item.quantity !== direct.quantity)) throw AppError.serviceUnavailable('Cart result could not be confirmed.', 'CART_RESULT_UNVERIFIED');
        await this.conversations.saveContext(userId, conversationId, context);
        await reply(direct.kind === 'add' ? `${item.name ?? 'The dish'} has been added to your cart.` : `Updated ${item.name ?? 'the dish'} to quantity ${direct.quantity}.`);
        return;
      }

      if (isExplicitCheckoutRequest(requested)) {
        const preview = await guard.execute('preview_order', {}, crypto.randomUUID());
        outcome = 'approval_required';
        await reply(`Order preview: INR ${String(preview.totalAmount)}${typeof preview.deliveryAddress === 'string' ? ` to ${preview.deliveryAddress}` : ''}. ${preview.destinationApproximate ? 'ETA uses the city-center approximation. ' : ''}Please confirm this address and order in a separate message to place it.`);
        return;
      }

      if (isDiscoveryRequest(requested) && !isCartMutationRequest(requested) && !isContextualCartEdit(requested)) {
        const c = context.constraints;
        const hasCurrentOrderLimits = Boolean(c.diet || c.allergens.length || c.maxBudget !== null || c.maxEtaMinutes !== null || c.cuisine || c.spiceLevel !== null || c.minSpiceLevel !== null || context.destination);
        const suggested: Record<string, unknown> = {};
        if (!hasCurrentOrderLimits) {
          const saved = await guard.call('get_preferences');
          if (!c.cuisineCleared && Array.isArray(saved.preferredCuisines) && typeof saved.preferredCuisines[0] === 'string') suggested.cuisine = saved.preferredCuisines[0];
          if (!c.spiceCleared && Number.isInteger(saved.preferredSpiceLevel)) suggested.spiceLevel = saved.preferredSpiceLevel;
        }
        const found = await guard.execute('search_restaurants', suggested, crypto.randomUUID());
        const rows = Array.isArray(found.items) ? found.items as Array<{ restaurant?: { name?: string; orderable?: boolean }; matchingDishes?: Array<{ name?: string; price?: string; spiceLevel?: number; available?: boolean }> }> : [];
        const dishes = rows.flatMap((row) => row.restaurant?.orderable === false ? [] : (row.matchingDishes ?? []).filter((dish) => dish.available !== false).map((dish) => ({ ...dish, restaurant: row.restaurant?.name ?? 'restaurant' }))).slice(0, 5);
        if (!dishes.length) {
          await reply('I found no matching dishes with your active restrictions. I have not relaxed your diet, allergens, budget, spice or delivery-time limits.');
        } else {
          const answer = `Matching dishes:\n${dishes.map((dish) => `- ${dish.name ?? 'Dish'} at ${dish.restaurant}: INR ${dish.price ?? 'unavailable'}, spice level ${String(dish.spiceLevel ?? 'unknown')}`).join('\n')}`;
          rememberPresentedDishes(context, answer);
          await reply(answer);
        }
        await this.conversations.saveContext(userId, conversationId, context);
        return;
      }

      const profile = await this.profiles.getProfileByUserId(userId);
      const messages: ModelMessage[] = loaded.messages.flatMap((row) => {
        const content = row.content as { text?: unknown };
        return (row.role === 'user' || row.role === 'assistant') && typeof content.text === 'string'
          ? [{ role: row.role, content: content.text.slice(0, 2000) } as ModelMessage] : [];
      });
      messages.push({ role: 'user', content: message });
      const google = createGoogleGenerativeAI({ apiKey: this.env.GOOGLE_GENERATIVE_AI_API_KEY });
      const executionGuard = guard;
      const tools = Object.fromEntries(MODEL_TOOL_NAMES.map((name) => {
        const definition = session!.definitions[name];
        return [name, { ...definition, execute: (args: Record<string, unknown>, options: { toolCallId: string }) => executionGuard.execute(name as ModelToolName, args, options.toolCallId) }];
      })) as ToolSet;
      const result = streamText({
        model: google(this.env.GENIE_MODEL),
        system: buildGenieSystemPrompt(profile, context),
        messages,
        tools,
        stopWhen: isStepCount(this.env.GENIE_MAX_STEPS),
        maxOutputTokens: this.env.GENIE_MAX_OUTPUT_TOKENS,
        maxRetries: 0,
        abortSignal: controller.signal,
        onStepFinish: ({ usage }) => {
          modelSteps++;
          inputTokens = (inputTokens ?? 0) + (usage?.inputTokens ?? 0);
          outputTokens = (outputTokens ?? 0) + (usage?.outputTokens ?? 0);
        },
      });
      const transactionalTurn = isCartMutationRequest(requested) || isContextualCartEdit(requested) || /\b(?:checkout|check out|place (?:my |the |an )?order|buy (?:it|this)|cancel (?:my |the )?order)\b/i.test(requested);
      if (!transactionalTurn) sink.merge(result.toUIMessageStream({ sendReasoning: false }));
      const answer = (await result.text).trim();
      if (transactionalTurn) {
        const pendingAfterModel = (context as ConversationContext).pending;
        if (pendingAfterModel) {
          outcome = 'approval_required';
          await reply(`Order preview: INR ${pendingAfterModel.totalAmount}${context.destination ? ` to ${context.destination.deliveryAddress} (city-center ETA approximation)` : ''}. Please confirm in a separate message to place it.`);
        } else if (verifiedCarts.length) {
          await reply(`Your cart is updated. The current total is INR ${String(verifiedCarts.at(-1)?.totalAmount ?? 'unavailable')}.`);
        } else if (verifiedOrders.length) {
          const order = verifiedOrders.at(-1)!;
          await reply(`Order ${String(order.id)} is now ${String(order.status).toLowerCase().replace(/_/g, ' ')}.`);
        } else if (/\b(?:checkout|check out|place|buy)\b/i.test(requested)) {
          await reply('An order needs a current preview and your explicit approval in a separate message. Please review your cart and request a preview.');
        } else {
          await reply('I could not verify a cart or order change. Please check your cart or orders before trying again.');
        }
        await this.conversations.saveContext(userId, conversationId, context);
        return;
      }
      if (answer) {
        rememberPresentedDishes(context, answer);
        await this.conversations.addMessage(userId, conversationId, 'assistant', { text: answer.slice(0, 10000), calls: toolHistory, presentations });
        replied = true;
      }
      const resultingPending = (context as ConversationContext).pending;
      if (resultingPending) {
        outcome = 'approval_required';
        await reply(`Order preview: INR ${resultingPending.totalAmount}${context.destination ? ` to ${context.destination.deliveryAddress} (city-center ETA approximation)` : ''}. Please confirm in a separate message to place it.`);
      } else if (!replied) {
        await reply('I could not complete that request. Please try again with a specific restaurant or dish.');
      }
      await this.conversations.saveContext(userId, conversationId, context);
    } catch (error) {
      const safe = safeError(error);
      outcome = controller.signal.aborted ? 'interrupted' : 'failed';
      errorCategory = safe.code;
      logger.warn('Genie execution failed.', { code: safe.code, userId, conversationId });
      if (!disconnect.aborted) {
        emit({ kind: 'execution_error', code: safe.code, data: { message: safe.message } });
      }
    } finally {
      toolCalls = guard?.calls ?? toolCalls;
      violations = guard?.violations ?? violations;
      if (session) await session.close().catch(() => undefined);
      if (lease) await this.conversations.releaseUserLease(userId, lease).catch(() => undefined);
      clearTimeout(timer);
      disconnect.removeEventListener('abort', onDisconnect);
      const metrics: GenieMetrics = { latencyMs: Date.now() - started, timeToFirstEventMs: firstEventAt === null ? null : firstEventAt - started, modelSteps, mcpToolCalls: toolCalls, inputTokens, outputTokens, estimatedCostUsd: estimateCost(this.env, inputTokens, outputTokens), model: this.env.GENIE_MODEL, outcome, constraintViolations: violations, errorCategory };
      if (!disconnect.aborted) emit({ kind: 'complete', data: { metrics } });
      logger.info('Genie execution metrics.', { ...metrics, userId, conversationId });
    }
  }
}
