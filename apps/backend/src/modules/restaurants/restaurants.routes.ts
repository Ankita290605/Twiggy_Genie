import { Router, type RequestHandler } from 'express';
import { menuFilterSchema, restaurantIdSchema, restaurantSearchSchema } from './restaurants.schemas.js';
import type { MenuService, RestaurantService } from './restaurants.service.js';

export function createRestaurantRouter(restaurants: RestaurantService, menu: MenuService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);
  router.get('/', async (req, res) => { res.json(await restaurants.search(req.auth!.userId, restaurantSearchSchema.parse(req.query))); });
  router.get('/:id/menu', async (req, res) => { res.json(await menu.list(req.auth!.userId, restaurantIdSchema.parse(req.params.id), menuFilterSchema.parse(req.query))); });
  router.get('/:id', async (req, res) => { res.json(await restaurants.get(req.auth!.userId, restaurantIdSchema.parse(req.params.id))); });
  return router;
}
