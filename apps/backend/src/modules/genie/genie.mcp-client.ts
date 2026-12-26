import { createMCPClient, type MCPClient } from '@ai-sdk/mcp';
import { AppError } from '../../shared/errors/app-error.js';

export const GENIE_MCP_TOOLS = [
  'search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order',
  'track_order', 'cancel_order', 'update_cart_item', 'remove_from_cart', 'clear_cart',
  'get_preferences', 'update_preferences',
] as const;
export type GenieMcpToolName = typeof GENIE_MCP_TOOLS[number];
const safeReads = new Set<GenieMcpToolName>(['search_restaurants', 'get_menu', 'view_cart', 'track_order', 'get_preferences']);

function toolError(result: { content?: unknown; toolResult?: unknown }) {
  const text = Array.isArray(result.content) ? (result.content[0] as { text?: unknown })?.text : undefined;
  if (typeof text === 'string') {
    try {
      const payload = JSON.parse(text) as { error?: { code?: string; message?: string; details?: unknown } };
      if (payload.error?.code) return payload.error;
    } catch { /* Use a safe generic error. */ }
  }
  return { code: 'MCP_TOOL_ERROR', message: 'The requested commerce action failed.' };
}

export class GenieMcpSession {
  private constructor(private readonly client: MCPClient, readonly definitions: Awaited<ReturnType<MCPClient['tools']>>, private readonly readRetries: number) {}

  static async open(url: string, bearerToken: string, readRetries: number): Promise<GenieMcpSession> {
    // This server uses the official SDK's 2025-11-25 stateless transport. The
    // AI SDK's newer discovery probe sends 2026-07-28, which this server rejects
    // with HTTP 400 before the client falls back to legacy initialization.
    const client = await createMCPClient({ transport: { type: 'http', url, headers: { Authorization: `Bearer ${bearerToken}` }, redirect: 'error' }, protocolVersionDiscovery: false, maxRetries: 0 });
    try {
      const discovered = await client.listTools();
      const names = new Set(discovered.tools.map((tool) => tool.name));
      for (const name of GENIE_MCP_TOOLS) {
        if (!names.has(name)) throw AppError.serviceUnavailable(`Required MCP tool unavailable: ${name}`, 'MCP_CONTRACT_MISMATCH');
        const contract = discovered.tools.find((tool) => tool.name === name);
        if (!contract?.inputSchema || !contract.outputSchema) throw AppError.serviceUnavailable(`Required MCP tool schema unavailable: ${name}`, 'MCP_CONTRACT_MISMATCH');
      }
      const definitions = await client.tools();
      return new GenieMcpSession(client, definitions, readRetries);
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  async call(name: GenieMcpToolName, args: Record<string, unknown> = {}, signal?: AbortSignal): Promise<Record<string, unknown>> {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await this.client.callTool({ name, arguments: args, options: signal ? { signal } : undefined });
        if (result.isError) {
          const error = toolError(result);
          throw new AppError(409, error.code ?? 'MCP_TOOL_ERROR', error.message ?? 'The requested commerce action failed.', error.details);
        }
        if (!result.structuredContent || Array.isArray(result.structuredContent)) throw new AppError(502, 'MCP_RESULT_INVALID', 'MCP tool returned no structured result.');
        return result.structuredContent as Record<string, unknown>;
      } catch (error) {
        if (error instanceof AppError) throw error;
        if (!safeReads.has(name) || attempt >= this.readRetries || signal?.aborted) throw AppError.serviceUnavailable('MCP connection failed.', 'MCP_UNAVAILABLE');
      }
    }
  }

  async close(): Promise<void> { await this.client.close(); }
}
