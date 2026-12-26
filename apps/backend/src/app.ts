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
import { EtaService } from './modules/commerce/eta.service.js';
import { CartService } from './modules/cart/cart.service.js';
import { createCartRouter } from './modules/cart/cart.routes.js';
import { OrderService } from './modules/orders/orders.service.js';
import { OrderSimulator } from './modules/orders/order-simulator.js';
import { createOrderRouter } from './modules/orders/orders.routes.js';
import { MenuService, RestaurantService } from './modules/restaurants/restaurants.service.js';
import { createRestaurantRouter } from './modules/restaurants/restaurants.routes.js';
import { createMcpRouter } from './modules/mcp/mcp.routes.js';
import { ConversationsService } from './modules/genie/conversations.service.js';
import { GenieService } from './modules/genie/genie.service.js';
import { createGenieRouter } from './modules/genie/genie.routes.js';

export interface AppDependencies {
  env: AppEnv;
  prisma: PrismaClient;
  tokenService?: TokenService;
  authService?: AuthService;
  profileService?: ProfileService;
  evalService?: EvalService;
  etaService?: EtaService;
  cartService?: CartService;
  orderService?: OrderService;
  menuService?: MenuService;
  restaurantService?: RestaurantService;
  conversationsService?: ConversationsService;
  genieService?: GenieService;
  checkDatabase?: () => Promise<void>;
  enableRateLimiting?: boolean;
}

export interface CreatedApp {
  app: Express;
  tokenService: TokenService;
  authService: AuthService;
  profileService: ProfileService;
  evalService: EvalService;
  etaService: EtaService;
  cartService: CartService;
  orderService: OrderService;
  orderSimulator: OrderSimulator;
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
  const etaService = deps.etaService ?? new EtaService(env.DELIVERY_SPEED_KMH);
  const cartService = deps.cartService ?? new CartService(prisma, etaService);
  const schedule = { acceptedSeconds: env.ORDER_ACCEPTED_SECONDS, preparingSeconds: env.ORDER_PREPARING_SECONDS, outForDeliverySeconds: env.ORDER_OUT_FOR_DELIVERY_SECONDS, deliveredSeconds: env.ORDER_DELIVERED_SECONDS };
  const orderService = deps.orderService ?? new OrderService(prisma, cartService, schedule);
  const menuService = deps.menuService ?? new MenuService(prisma, etaService);
  const restaurantService = deps.restaurantService ?? new RestaurantService(prisma, menuService);
  const conversationsService = deps.conversationsService ?? new ConversationsService(prisma);
  const genieService = deps.genieService ?? new GenieService(env, conversationsService, profileService, { restaurants: restaurantService, menu: menuService, cart: cartService, orders: orderService, profiles: profileService });
  const orderSimulator = new OrderSimulator(prisma, schedule, env.ORDER_SIMULATOR_POLL_MS, env.ORDER_SIMULATOR_BATCH_SIZE);

  const checkDatabase = deps.checkDatabase ?? (() => verifyDatabaseConnection(prisma));
  const enableRateLimiting = deps.enableRateLimiting ?? true;

  const authenticate = createAuthenticateMiddleware(tokenService, env.corsOrigins, prisma);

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

  const mcpRateLimiter = createRateLimiter(
    { windowMs: env.MCP_RATE_LIMIT_WINDOW_MS, max: env.MCP_RATE_LIMIT_MAX, enabled: enableRateLimiting, trustProxyEnabled },
    'Too many MCP requests. Please try again shortly.',
  );

  const genieRateLimiter = createRateLimiter(
    { windowMs: env.GENIE_RATE_LIMIT_WINDOW_MS, max: env.GENIE_RATE_LIMIT_MAX, enabled: enableRateLimiting, trustProxyEnabled },
    'Too many Genie chat requests. Please try again shortly.',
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
  // Private API responses must not be stored by an external frontend proxy.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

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

  app.use('/api/auth', createAuthRouter(authService, authenticate, authRateLimiter, { allowedOrigins: env.corsOrigins, secureCookie: env.NODE_ENV === 'production', sameSite: env.WEB_SESSION_SAME_SITE, expiresIn: env.JWT_EXPIRES_IN }));
  app.use('/api/profile', createProfileRouter(profileService, authenticate));
  app.use('/api/eval', createEvalRouter(evalService, evalRateLimiter));
  app.use('/api/restaurants', createRestaurantRouter(restaurantService, menuService, authenticate));
  app.use('/api/cart', createCartRouter(cartService, authenticate));
  app.use('/api/orders', createOrderRouter(orderService, authenticate));
  app.use('/api/genie', createGenieRouter(conversationsService, genieService, authenticate, genieRateLimiter));
  app.use('/mcp', createMcpRouter({ restaurants: restaurantService, menu: menuService, cart: cartService, orders: orderService, profiles: profileService }, authenticate, mcpRateLimiter, env.corsOrigins));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, tokenService, authService, profileService, evalService, etaService, cartService, orderService, orderSimulator };
}
