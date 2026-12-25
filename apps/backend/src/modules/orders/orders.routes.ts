import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { cancelOrderSchema, listOrdersSchema, orderIdSchema, placeOrderSchema, previewSchema } from './orders.schemas.js';
import type { OrderService } from './orders.service.js';

export function createOrderRouter(orders: OrderService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);
  router.post('/preview', validateBody(previewSchema), async (req, res) => { res.json(await orders.preview(req.auth!.userId, req.body)); });
  router.post('/', validateBody(placeOrderSchema), async (req, res) => { res.status(201).json(await orders.place(req.auth!.userId, req.body)); });
  router.get('/', async (req, res) => { const query = listOrdersSchema.parse(req.query); res.json(await orders.list(req.auth!.userId, query.page, query.limit)); });
  router.get('/:id', async (req, res) => { res.json(await orders.get(req.auth!.userId, orderIdSchema.parse(req.params.id))); });
  router.post('/:id/cancel', validateBody(cancelOrderSchema), async (req, res) => { res.json(await orders.cancel(req.auth!.userId, orderIdSchema.parse(req.params.id), req.body.reason)); });
  return router;
}
