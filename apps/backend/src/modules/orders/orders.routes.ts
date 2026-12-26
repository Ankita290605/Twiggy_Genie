import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { cancelOrderSchema, listOrdersSchema, orderIdSchema, placeOrderSchema, previewSchema } from './orders.schemas.js';
import type { OrderService } from './orders.service.js';
import { subscribeOrderStatus } from './order-events.js';

export function createOrderRouter(orders: OrderService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);
  router.post('/preview', validateBody(previewSchema), async (req, res) => { res.json(await orders.preview(req.auth!.userId, req.body)); });
  router.post('/', validateBody(placeOrderSchema), async (req, res) => { res.status(201).json(await orders.place(req.auth!.userId, req.body)); });
  router.get('/', async (req, res) => { const query = listOrdersSchema.parse(req.query); res.json(await orders.list(req.auth!.userId, query.page, query.limit)); });
  router.get('/:id/events', async (req, res) => {
    const id = orderIdSchema.parse(req.params.id);
    const order = await orders.get(req.auth!.userId, id);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    const send = (status: typeof order.status) => { if (!res.writableEnded) res.write(`event: status\ndata: ${JSON.stringify({ orderId: id, status })}\n\n`); };
    const unsubscribe = subscribeOrderStatus(id, send);
    if (!unsubscribe) { res.status(503).end(); return; }
    send(order.status);
    const heartbeat = setInterval(() => { if (!res.writableEnded) res.write(': keep-alive\n\n'); }, 25000);
    heartbeat.unref();
    res.once('close', () => { clearInterval(heartbeat); unsubscribe(); });
  });
  router.get('/:id', async (req, res) => { res.json(await orders.get(req.auth!.userId, orderIdSchema.parse(req.params.id))); });
  router.post('/:id/cancel', validateBody(cancelOrderSchema), async (req, res) => { res.json(await orders.cancel(req.auth!.userId, orderIdSchema.parse(req.params.id), req.body.reason)); });
  return router;
}
