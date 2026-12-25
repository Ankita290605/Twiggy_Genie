import { defineConfig } from 'prisma/config';
import { loadRootEnv } from './src/config/load-env.js';

// Load the single repository-root .env file for all Prisma CLI commands
// (validate, generate, migrate dev/deploy/status, studio) without overriding
// already-defined process environment variables.
loadRootEnv();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
});
