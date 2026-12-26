import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { AuthController } from './auth.controller.js';
import { loginSchema, signupSchema } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';
import { WEB_SESSION_COOKIE } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors/app-error.js';

export function createAuthRouter(
  authService: AuthService,
  authenticate: RequestHandler,
  authRateLimiter: RequestHandler,
  web: { allowedOrigins: string[]; secureCookie: boolean; sameSite: 'strict' | 'none'; expiresIn: string } = { allowedOrigins: [], secureCookie: false, sameSite: 'strict', expiresIn: '24h' },
): Router {
  const router = Router();
  const controller = new AuthController(authService);

  router.post('/signup', authRateLimiter, validateBody(signupSchema), controller.signup);
  router.post('/login', authRateLimiter, validateBody(loginSchema), controller.login);
  router.get('/me', authenticate, controller.me);

  const requireWebOrigin: RequestHandler = (req, _res, next) => {
    if (!req.headers.origin || !web.allowedOrigins.includes(req.headers.origin)) return next(AppError.forbidden('Browser request origin is not allowed.', 'ORIGIN_NOT_ALLOWED'));
    next();
  };
  const duration = /^(\d+)([smhd])$/.exec(web.expiresIn);
  if (!duration) throw new Error('Invalid web session duration.');
  const unitMs = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[duration[2] as 's' | 'm' | 'h' | 'd'];
  const maxAge = Number(duration[1]) * unitMs;
  const clearOptions = { httpOnly: true, secure: web.secureCookie, sameSite: web.sameSite, path: '/api' } as const;
  const cookieOptions = { ...clearOptions, maxAge };
  router.post('/web/signup', requireWebOrigin, authRateLimiter, validateBody(signupSchema), async (req, res) => {
    const { token, ...result } = await authService.signup(signupSchema.parse(req.body));
    res.set('Cache-Control', 'no-store').cookie(WEB_SESSION_COOKIE, token, cookieOptions).status(201).json({ success: true, data: result });
  });
  router.post('/web/login', requireWebOrigin, authRateLimiter, validateBody(loginSchema), async (req, res) => {
    const { token, ...result } = await authService.login(loginSchema.parse(req.body));
    res.set('Cache-Control', 'no-store').cookie(WEB_SESSION_COOKIE, token, cookieOptions).json({ success: true, data: result });
  });
  router.post('/web/logout', requireWebOrigin, (_req, res) => {
    res.clearCookie(WEB_SESSION_COOKIE, clearOptions).status(204).send();
  });

  return router;
}
