import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from '@prisma/client';
import type { AppEnv } from './config/env.js';
import { verifyDatabaseConnection } from './config/prisma.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { requestLogger } from './middleware/request-logger.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { TokenService } from './modules/auth/token.service.js';
import { createEvalRouter } from './modules/eval/eval.routes.js';
import { EvalService } from './modules/eval/eval.service.js';
import { createProfileRouter } from './modules/profile/profile.routes.js';
import { ProfileService } from './modules/profile/profile.service.js';

export interface AppDependencies {
  env: AppEnv;
  prisma: PrismaClient;
  tokenService?: TokenService;
  authService?: AuthService;
  profileService?: ProfileService;
  evalService?: EvalService;
  checkDatabase?: () => Promise<void>;
  enableRateLimiting?: boolean;
}

export interface CreatedApp {
  app: Express;
  tokenService: TokenService;
  authService: AuthService;
  profileService: ProfileService;
  evalService: EvalService;
}

export function createApp(deps: AppDependencies): CreatedApp {
  const { env, prisma } = deps;

  const tokenService =
    deps.tokenService ??
    new TokenService({
      secret: env.JWT_SECRET,
      expiresIn: env.JWT_EXPIRES_IN,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });

  const authService =
    deps.authService ?? new AuthService(prisma, tokenService, env.BCRYPT_SALT_ROUNDS);
  const profileService = deps.profileService ?? new ProfileService(prisma);
  const evalService = deps.evalService ?? new EvalService(prisma, tokenService);

  const checkDatabase = deps.checkDatabase ?? (() => verifyDatabaseConnection(prisma));
  const enableRateLimiting = deps.enableRateLimiting ?? true;

  const authenticate = createAuthenticateMiddleware(tokenService);

  const trustProxyEnabled = env.trustProxy !== false;

  const authRateLimiter = createRateLimiter(
    {
      windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
      max: env.AUTH_RATE_LIMIT_MAX,
      enabled: enableRateLimiting,
      trustProxyEnabled,
    },
    'Too many authentication attempts. Please try again later.',
  );

  const evalRateLimiter = createRateLimiter(
    {
      windowMs: env.EVAL_TOKEN_RATE_LIMIT_WINDOW_MS,
      max: env.EVAL_TOKEN_RATE_LIMIT_MAX,
      enabled: enableRateLimiting,
      trustProxyEnabled,
    },
    'Too many evaluation token requests. Please try again shortly.',
  );

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server / CLI requests with no Origin header (e.g. eval harness, curl)
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(requestLogger);

  app.get('/api/health', async (_req, res) => {
    const timestamp = new Date().toISOString();
    try {
      await checkDatabase();
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        timestamp,
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'unavailable',
        timestamp,
      });
    }
  });

  app.use('/api/auth', createAuthRouter(authService, authenticate, authRateLimiter));
  app.use('/api/profile', createProfileRouter(profileService, authenticate));
  app.use('/api/eval', createEvalRouter(evalService, evalRateLimiter));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, tokenService, authService, profileService, evalService };
}
