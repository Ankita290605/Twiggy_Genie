import crypto from 'node:crypto';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { isStepCount, streamText, type ModelMessage, type ToolSet, type UIMessageStreamWriter } from 'ai';
import type { AppEnv } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { ProfileService } from '../profile/profile.service.js';
import { ConversationsService } from './conversations.service.js';
import { decryptChallenge, encryptChallenge } from './genie.approval.js';
import { parseApproval, parsePersistentPreference, updateConstraints } from './genie.constraints.js';
import { GenieMcpSession } from './genie.mcp-client.js';
import { GenieDirectSession } from './genie.direct-session.js';
import type { McpServices } from '../mcp/mcp.server.js';
import { estimateCost, type GenieMetrics } from './genie.metrics.js';
import type { ConversationContext, GenieAction } from './genie.schemas.js';
import { buildGenieSystemPrompt } from './genie.system-prompt.js';
import { GenieToolGuard, MODEL_TOOL_NAMES, type ModelToolName } from './genie.tools.js';
import type { GenieEvent } from './genie.types.js';
import { directCartAction, rememberPresentedDishes } from './genie.references.js';

export interface GenieStreamSink {
  event: (event: GenieEvent) => void;
  text: (value: string) => void;
  merge: UIMessageStreamWriter['merge'];
}

function safeError(error: unknown): { code: string; message: string } {
  if (error instanceof AppError) return { code: error.code, message: error.message };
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
    const toolHistory: Array<{ kind: string; tool: string; toolCallId: string; code?: string; durationMs?: number }> = [];
    const emit = (event: GenieEvent) => {
      if (firstEventAt === null) firstEventAt = Date.now();
      if (['tool_start', 'tool_result', 'tool_failure'].includes(event.kind) && event.tool && event.toolCallId) toolHistory.push({ kind: event.kind, tool: event.tool, toolCallId: event.toolCallId, ...(event.code ? { code: event.code } : {}), ...(typeof event.data?.durationMs === 'number' ? { durationMs: event.data.durationMs } : {}) });
      sink.event(event);
    };
    const reply = async (value: string) => {
      if (firstEventAt === null) firstEventAt = Date.now();
      sink.text(value);
      replied = true;
      await this.conversations.addMessage(userId, conversationId, 'assistant', { text: value });
    };
    try {
      if (!this.env.GOOGLE_GENERATIVE_AI_API_KEY) throw AppError.serviceUnavailable('Genie is not configured.', 'GEMINI_KEY_MISSING');
      lease = await this.conversations.acquireUserLease(userId, this.env.GENIE_MAX_DURATION_MS);
      const loaded = await this.conversations.load(userId, conversationId, this.env.GENIE_MAX_MESSAGES);
      const context = loaded.context;
      await this.conversations.addMessage(userId, conversationId, 'user', { text: message });
      session = await GenieMcpSession.open(this.env.genieMcpUrl, bearer, this.env.GENIE_READ_RETRIES);
      guard = new GenieToolGuard(session, context, message, this.env.GENIE_MAX_TOOL_CALLS, () => this.conversations.saveContext(userId, conversationId, context), emit, controller.signal);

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
        const consent = parseApproval(message);
        if (consent === 'deny') {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('Checkout cancelled. Your cart is still available.');
          return;
        }
        if (consent !== 'approve') {
          await reply('Please clearly confirm the order, or say cancel.');
          return;
        }
        if (new Date(pending.expiresAt).getTime() <= Date.now()) {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('The order preview expired. Please request a new preview.');
          return;
        }
        const cart = await guard.call('view_cart');
        if (cart.version !== pending.cartVersion || cart.totalAmount !== pending.totalAmount) {
          context.pending = null;
          await this.conversations.saveContext(userId, conversationId, context);
          await reply('Your cart changed. Please request a new order preview.');
          return;
        }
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

      const changed = updateConstraints(context.constraints, message);
      if (changed.clarification) { await reply(changed.clarification); return; }
      if (changed.changed) {
        context.constraints = changed.constraints;
        await this.conversations.saveContext(userId, conversationId, context);
      }
      const preference = parsePersistentPreference(message);
      if (preference.clarification) { await reply(preference.clarification); return; }
      if (preference.input) {
        await guard.call('update_preferences', preference.input);
        await reply('I saved that preference for future conversations.');
        return;
      }

      const direct = directCartAction(context, message);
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
      sink.merge(result.toUIMessageStream({ sendReasoning: false }));
      const answer = (await result.text).trim();
      if (answer) {
        rememberPresentedDishes(context, answer);
        await this.conversations.addMessage(userId, conversationId, 'assistant', { text: answer.slice(0, 10000) });
        replied = true;
      }
      const resultingPending = (context as ConversationContext).pending;
      if (resultingPending) {
        outcome = 'approval_required';
        await reply(`Order preview: INR ${resultingPending.totalAmount}. Please confirm in a separate message to place it.`);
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
        sink.text(safe.message);
      }
    } finally {
      toolCalls = guard?.calls ?? toolCalls;
      violations = guard?.violations ?? violations;
      if (toolHistory.length) await this.conversations.addMessage(userId, conversationId, 'tool', { calls: toolHistory }).catch(() => undefined);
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
