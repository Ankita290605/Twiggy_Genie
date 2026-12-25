import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { AuthController } from './auth.controller.js';
import { loginSchema, signupSchema } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(
  authService: AuthService,
  authenticate: RequestHandler,
  authRateLimiter: RequestHandler,
): Router {
  const router = Router();
  const controller = new AuthController(authService);

  router.post('/signup', authRateLimiter, validateBody(signupSchema), controller.signup);
  router.post('/login', authRateLimiter, validateBody(loginSchema), controller.login);
  router.get('/me', authenticate, controller.me);

  return router;
}
