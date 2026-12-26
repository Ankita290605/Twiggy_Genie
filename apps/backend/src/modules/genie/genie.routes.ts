import crypto from 'node:crypto';
import { createUIMessageStream, pipeUIMessageStreamToResponse, type UIMessage } from 'ai';
import { Router, type RequestHandler } from 'express';
import { extractRequestToken } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { AppError } from '../../shared/errors/app-error.js';
import { ConversationsService } from './conversations.service.js';
import { GenieService } from './genie.service.js';
import { chatSchema, conversationIdSchema, createConversationSchema, genieActionSchema, listConversationsSchema } from './genie.schemas.js';
import type { GenieEvent } from './genie.types.js';

export function createGenieRouter(conversations: ConversationsService, genie: GenieService, authenticate: RequestHandler, chatRateLimiter: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);
  router.post('/conversations', validateBody(createConversationSchema), async (req, res) => {
    const input = createConversationSchema.parse(req.body);
    res.status(201).json({ conversation: await conversations.create(req.auth!.userId, input.title) });
  });
  router.get('/conversations', async (req, res) => {
    const input = listConversationsSchema.parse(req.query);
    res.json(await conversations.list(req.auth!.userId, input.page, input.limit));
  });
  router.get('/conversations/:id', async (req, res) => {
    const id = conversationIdSchema.parse(req.params.id);
    res.json({ conversation: await conversations.get(req.auth!.userId, id) });
  });
  router.delete('/conversations/:id', async (req, res) => {
    const id = conversationIdSchema.parse(req.params.id);
    await conversations.delete(req.auth!.userId, id);
    res.status(204).send();
  });
  router.post('/conversations/:id/actions', chatRateLimiter, validateBody(genieActionSchema), async (req, res) => {
    const id = conversationIdSchema.parse(req.params.id);
    const bearer = extractRequestToken(req)?.token;
    if (!bearer) throw AppError.unauthorized('Missing authenticated session.');
    res.json(await genie.action(req.auth!.userId, id, bearer, genieActionSchema.parse(req.body)));
  });
  router.post('/conversations/:id/chat', chatRateLimiter, validateBody(chatSchema), async (req, res) => {
    const id = conversationIdSchema.parse(req.params.id);
    const input = chatSchema.parse(req.body);
    const bearer = extractRequestToken(req)?.token;
    if (!bearer) throw AppError.unauthorized('Missing bearer token.');
    await conversations.get(req.auth!.userId, id);
    const disconnect = new AbortController();
    res.once('close', () => { if (!res.writableEnded) disconnect.abort(); });
    const stream = createUIMessageStream<UIMessage<unknown, { genie: GenieEvent }>>({
      execute: async ({ writer }) => {
        const text = (value: string) => {
          const textId = crypto.randomUUID();
          writer.write({ type: 'text-start', id: textId });
          writer.write({ type: 'text-delta', id: textId, delta: value });
          writer.write({ type: 'text-end', id: textId });
        };
        await genie.chat(req.auth!.userId, id, bearer, input.message, {
          event: (event) => writer.write({ type: 'data-genie', data: event }),
          text,
          merge: (source) => writer.merge(source as never),
        }, disconnect.signal);
      },
    });
    pipeUIMessageStreamToResponse({ response: res, stream });
  });
  return router;
}
