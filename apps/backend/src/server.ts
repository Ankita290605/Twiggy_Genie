import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectPrisma, getPrisma, verifyDatabaseConnection } from './config/prisma.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const prisma = getPrisma();

  try {
    await verifyDatabaseConnection(prisma);
    logger.info('Database connection verified.');
  } catch (err) {
    logger.error('Failed to connect to PostgreSQL during startup.', {
      reason: err instanceof Error ? err.message : 'Unknown database error',
    });
    await disconnectPrisma();
    process.exit(1);
  }

  const { app, authService, orderSimulator } = createApp({ env, prisma });
  await authService.warmUp();

  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info('Twiggy Genie backend listening.', {
      port: env.PORT,
      environment: env.NODE_ENV,
    });
  });
  if (env.ORDER_SIMULATOR_ENABLED) orderSimulator.start();

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    const workerStopped = orderSimulator.stop();
    logger.info('Graceful shutdown initiated.', { signal });

    server.close(async (closeErr) => {
      await workerStopped;
      if (closeErr) {
        logger.error('Error while closing HTTP server.', {
          errorName: closeErr.name,
        });
      }
      try {
        await disconnectPrisma();
        logger.info('Prisma client disconnected.');
        process.exit(closeErr ? 1 : 0);
      } catch (disconnectErr) {
        logger.error('Error disconnecting Prisma client.', {
          errorName: disconnectErr instanceof Error ? disconnectErr.name : 'UnknownError',
        });
        process.exit(1);
      }
    });

    // Force exit if connections hang during shutdown.
    setTimeout(() => {
      logger.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal startup error.', {
    reason: err instanceof Error ? err.message : 'Unknown error',
  });
  process.exit(1);
});
