import { createApp } from './app.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectPrisma, getPrisma, verifyDatabaseConnection } from './config/prisma.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  try {
    const info = JSON.parse(readFileSync(new URL('./build-info.json', import.meta.url), 'utf8')) as {
      commit?: string; compiledGenieSha256?: string; explicitMenuRoutePresent?: boolean;
    };
    const compiled = readFileSync(new URL('./modules/genie/genie.service.js', import.meta.url));
    const hash = createHash('sha256').update(compiled).digest('hex');
    logger.info('Backend artifact identity.', {
      commit: info.commit ?? 'unavailable',
      genieArtifactSha256Prefix: hash.slice(0, 12),
      manifestMatchesArtifact: info.compiledGenieSha256 === hash,
      explicitMenuRoutePresent: info.explicitMenuRoutePresent === true && compiled.includes('explicitMenuRequest(requested)'),
    });
  } catch (error) {
    logger.warn('Backend artifact identity unavailable.', { errorName: error instanceof Error ? error.name : 'UnknownError' });
  }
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
