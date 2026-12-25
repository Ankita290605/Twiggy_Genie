import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { addCartItemSchema, cartDishIdSchema, updateCartItemSchema } from './cart.schemas.js';
import type { CartService } from './cart.service.js';

export function createCartRouter(cart: CartService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);
  router.get('/', async (req, res) => { res.json(await cart.get(req.auth!.userId)); });
  router.post('/items', validateBody(addCartItemSchema), async (req, res) => { res.json(await cart.add(req.auth!.userId, req.body)); });
  router.patch('/items/:dishId', validateBody(updateCartItemSchema), async (req, res) => { res.json(await cart.setQuantity(req.auth!.userId, cartDishIdSchema.parse(req.params.dishId), req.body.quantity)); });
  router.delete('/items/:dishId', async (req, res) => { res.json(await cart.remove(req.auth!.userId, cartDishIdSchema.parse(req.params.dishId))); });
  router.delete('/', async (req, res) => { res.json(await cart.clear(req.auth!.userId)); });
  return router;
}
