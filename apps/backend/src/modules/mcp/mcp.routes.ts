import { Router, type RequestHandler } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { logger } from '../../config/logger.js';
import type { McpServices } from './mcp.server.js';
import { createMcpServer } from './mcp.server.js';

function unsupportedMethod(res: Parameters<RequestHandler>[1]): void {
  res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed in stateless MCP mode.' }, id: null });
}

export function createMcpRouter(services: McpServices, authenticate: RequestHandler, rateLimiter: RequestHandler, allowedOrigins: string[]): Router {
  const router = Router();
  router.use((req, res, next) => {
    if (req.headers.origin && !allowedOrigins.includes(req.headers.origin)) {
      res.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Origin is not allowed.' } });
      return;
    }
    next();
  });
  router.use(rateLimiter, authenticate);

  router.post('/', async (req, res) => {
    const server = createMcpServer(req.auth!.userId, services, req.requestId ?? 'unavailable');
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    let closed = false;
    const cleanup = async () => {
      if (closed) return;
      closed = true;
      await transport.close();
      await server.close();
    };
    res.once('close', () => { void cleanup(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req as unknown as Parameters<typeof transport.handleRequest>[0], res, req.body);
    } catch (error) {
      logger.error('MCP HTTP request failed.', { errorName: error instanceof Error ? error.name : 'UnknownError' });
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      await cleanup();
    }
  });
  router.get('/', (_req, res) => unsupportedMethod(res));
  router.delete('/', (_req, res) => unsupportedMethod(res));
  router.all('/', (_req, res) => unsupportedMethod(res));
  return router;
}
