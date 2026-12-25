import { PrismaClient } from '@prisma/client';

let prismaInstance: PrismaClient | null = null;

/**
 * Returns the single shared PrismaClient instance for this process.
 * Lazily instantiated so unit tests that mock the database do not open pools.
 */
export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log:
        process.env.NODE_ENV === 'development'
          ? ['warn', 'error']
          : ['error'],
    });
  }
  return prismaInstance;
}

export async function disconnectPrisma(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}

export function describeDatabaseError(err: unknown): string {
  if (err && typeof err === 'object') {
    const code = 'code' in err ? String(err.code) : undefined;
    if (code === 'P1000') {
      return 'Database authentication failed. Check DATABASE_URL credentials.';
    }
    if (code === 'P1001') {
      return 'Cannot reach the PostgreSQL database server. Verify host, port, and network access.';
    }
    if (code === 'P1002') {
      return 'Timed out waiting to connect to the PostgreSQL database.';
    }
    if (code === 'P1003') {
      return 'Target PostgreSQL database does not exist.';
    }
  }
  if (err instanceof Error && /ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(err.message)) {
    return 'Unable to establish a network connection to PostgreSQL.';
  }
  return 'Database connection check failed.';
}

export async function verifyDatabaseConnection(client: PrismaClient = getPrisma()): Promise<void> {
  try {
    await client.$queryRaw`SELECT 1`;
  } catch (err) {
    throw new Error(describeDatabaseError(err));
  }
}
