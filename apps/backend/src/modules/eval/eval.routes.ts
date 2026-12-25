import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { EvalController } from './eval.controller.js';
import { evalTokenRequestSchema } from './eval.schemas.js';
import type { EvalService } from './eval.service.js';

export function createEvalRouter(
  evalService: EvalService,
  evalRateLimiter: RequestHandler,
): Router {
  const router = Router();
  const controller = new EvalController(evalService);

  router.post('/token', evalRateLimiter, validateBody(evalTokenRequestSchema), controller.issueToken);

  return router;
}
