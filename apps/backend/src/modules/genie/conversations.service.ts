import crypto from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { conversationContextSchema, initialConversationContext, type ConversationContext } from './genie.schemas.js';

function parseContext(value: unknown): ConversationContext {
  const parsed = conversationContextSchema.safeParse(value);
  if (!parsed.success) throw new AppError(500, 'GENIE_CONTEXT_INVALID', 'Conversation context is invalid.');
  return parsed.data;
}

export class ConversationsService {
  constructor(private readonly prisma: PrismaClient) {}

  async create(userId: string, title = 'New conversation') {
    const row = await this.prisma.conversation.create({ data: { userId, title, context: initialConversationContext() } });
    return this.summary(row);
  }

  async list(userId: string, page: number, limit: number) {
    const rows = await this.prisma.conversation.findMany({ where: { userId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit + 1 });
    return { items: rows.slice(0, limit).map((row) => this.summary(row)), page, limit, hasMore: rows.length > limit };
  }

  async get(userId: string, id: string) {
    const row = await this.prisma.conversation.findFirst({ where: { id, userId }, include: { messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20 } } });
    if (!row) throw AppError.notFound('Conversation not found.', 'CONVERSATION_NOT_FOUND');
    const context = parseContext(row.context);
    return { ...this.summary(row), constraints: context.constraints, destination: context.destination, pendingApproval: context.pending ? { state: context.pending.state, expiresAt: context.pending.expiresAt, totalAmount: context.pending.totalAmount } : null, messages: row.messages.reverse().map((message) => ({ id: message.id, role: message.role, content: message.content, createdAt: message.createdAt.toISOString() })) };
  }

  async load(userId: string, id: string, messageLimit: number) {
    const row = await this.prisma.conversation.findFirst({ where: { id, userId }, include: { messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: messageLimit } } });
    if (!row) throw AppError.notFound('Conversation not found.', 'CONVERSATION_NOT_FOUND');
    return { conversation: row, context: parseContext(row.context), messages: row.messages.reverse() };
  }

  async delete(userId: string, id: string) {
    const deleted = await this.prisma.conversation.deleteMany({ where: { id, userId } });
    if (!deleted.count) throw AppError.notFound('Conversation not found.', 'CONVERSATION_NOT_FOUND');
  }

  async saveContext(userId: string, id: string, context: ConversationContext) {
    const parsed = conversationContextSchema.parse(context);
    const updated = await this.prisma.conversation.updateMany({ where: { id, userId }, data: { context: parsed as Prisma.InputJsonValue, version: { increment: 1 } } });
    if (!updated.count) throw AppError.notFound('Conversation not found.', 'CONVERSATION_NOT_FOUND');
  }

  async addMessage(userId: string, id: string, role: 'user' | 'assistant' | 'tool', content: Record<string, unknown>) {
    const exists = await this.prisma.conversation.findFirst({ where: { id, userId }, select: { id: true } });
    if (!exists) throw AppError.notFound('Conversation not found.', 'CONVERSATION_NOT_FOUND');
    await this.prisma.conversationMessage.create({ data: { conversationId: id, role, content: content as Prisma.InputJsonValue } });
  }

  async titleFromFirstRequest(userId: string, id: string, message: string): Promise<void> {
    const request = message.replace(/\s+/g, ' ').trim();
    if (request.length < 8 || /^(?:hello|hi|hey|thanks|thank you)[.!? ]*$/i.test(request)) return;
    const title = request.length > 60 ? `${request.slice(0, 57).trimEnd()}…` : request;
    await this.prisma.conversation.updateMany({ where: { id, userId, title: 'New conversation' }, data: { title } });
  }

  async acquireUserLease(userId: string, durationMs: number): Promise<string> {
    const token = crypto.randomUUID();
    const claimed = await this.prisma.userProfile.updateMany({ where: { userId, OR: [{ genieLeaseUntil: null }, { genieLeaseUntil: { lt: new Date() } }] }, data: { genieLeaseToken: token, genieLeaseUntil: new Date(Date.now() + durationMs + 15000) } });
    if (!claimed.count) throw AppError.conflict('Another Genie request is already running for this user.', 'GENIE_BUSY');
    return token;
  }

  async releaseUserLease(userId: string, token: string): Promise<void> {
    await this.prisma.userProfile.updateMany({ where: { userId, genieLeaseToken: token }, data: { genieLeaseToken: null, genieLeaseUntil: null } });
  }

  private summary(row: { id: string; title: string; createdAt: Date; updatedAt: Date }) {
    return { id: row.id, title: row.title, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
  }
}
