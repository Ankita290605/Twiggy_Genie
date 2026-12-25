import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ZodError } from 'zod';
import { logger } from '../../config/logger.js';
import { AppError } from '../../shared/errors/app-error.js';
import { Prisma } from '@prisma/client';

export async function executeTool<T extends object>(work: () => Promise<T>, diagnostic?: { operation: string; requestId: string }): Promise<CallToolResult> {
  const startedAt = performance.now();
  try {
    const result = await work();
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result as Record<string, unknown> };
  } catch (error) {
    if (error instanceof AppError) {
      const payload = { error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } };
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(payload) }] };
    }
    if (error instanceof ZodError) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Invalid tool arguments.' } }) }] };
    }
    logger.error('MCP tool execution failed.', {
      operation: diagnostic?.operation ?? 'unknown_tool',
      requestId: diagnostic?.requestId ?? 'unavailable',
      errorCategory: error instanceof Prisma.PrismaClientKnownRequestError ? 'PRISMA_KNOWN' : error instanceof Prisma.PrismaClientInitializationError ? 'PRISMA_CONNECTION' : 'UNEXPECTED',
      errorName: error instanceof Error ? error.name : 'UnknownError',
      ...(error instanceof Prisma.PrismaClientKnownRequestError ? { errorCode: error.code } : {}),
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    });
    return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Tool execution failed.' } }) }] };
  }
}
