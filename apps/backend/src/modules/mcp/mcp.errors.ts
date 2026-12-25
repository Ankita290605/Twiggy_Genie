import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ZodError } from 'zod';
import { logger } from '../../config/logger.js';
import { AppError } from '../../shared/errors/app-error.js';

export async function executeTool<T extends object>(work: () => Promise<T>): Promise<CallToolResult> {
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
    logger.error('MCP tool execution failed.', { errorName: error instanceof Error ? error.name : 'UnknownError' });
    return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Tool execution failed.' } }) }] };
  }
}
