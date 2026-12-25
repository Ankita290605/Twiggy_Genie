import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { ProfileController } from './profile.controller.js';
import { updateProfileSchema } from './profile.schemas.js';
import type { ProfileService } from './profile.service.js';

export function createProfileRouter(
  profileService: ProfileService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = new ProfileController(profileService);

  router.use(authenticate);
  router.get('/', controller.getProfile);
  router.patch('/', validateBody(updateProfileSchema), controller.updateProfile);

  return router;
}
