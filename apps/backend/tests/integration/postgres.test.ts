import crypto from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const appDatabaseUrl = process.env.DATABASE_URL?.trim();
const hasIsolatedTestDb = Boolean(testDatabaseUrl);

// Safety guard: refuse to execute against the configured application database.
if (testDatabaseUrl && appDatabaseUrl && testDatabaseUrl === appDatabaseUrl) {
  throw new Error(
    'Refusing to run PostgreSQL integration tests: TEST_DATABASE_URL must be an isolated database distinct from DATABASE_URL.',
  );
}

describe.skipIf(!hasIsolatedTestDb)('PostgreSQL integration tests (TEST_DATABASE_URL)', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>['app'];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const dbUrl = testDatabaseUrl as string;
    const env = parseEnv({
      NODE_ENV: 'test',
      PORT: '5000',
      DATABASE_URL: dbUrl,
      DIRECT_URL: process.env.TEST_DIRECT_URL?.trim() || dbUrl,
      JWT_SECRET:
        process.env.JWT_SECRET || 'postgres-integration-test-secret-over-32-characters',
      JWT_EXPIRES_IN: '1h',
      JWT_ISSUER: 'twiggy-genie-pg-test',
      JWT_AUDIENCE: 'twiggy-genie-pg-test-clients',
      BCRYPT_SALT_ROUNDS: '4',
      TRUST_PROXY: 'false',
    });

    prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma.$queryRaw`SELECT 1`;
    app = createApp({ env, prisma, enableRateLimiting: false }).app;
  });

  afterAll(async () => {
    if (prisma) {
      // Only remove records created by this test run — never TRUNCATE or RESET.
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      await prisma.$disconnect();
    }
  });

  it('enforces PostgreSQL CHECK constraints including users_eval_no_login_chk', async () => {
    const badEvalEmail = `pg-bad-eval-${crypto.randomUUID()}@eval.twiggy-genie.internal`;
    await expect(
      prisma.user.create({
        data: {
          name: 'Invalid Eval',
          email: badEvalEmail,
          passwordHash: '$2b$12$notAllowedForEvalAccountHashValue00000000000000000000',
          accountType: 'eval',
        },
      }),
    ).rejects.toThrow();

    const badUserId = crypto.randomUUID();
    await prisma.user.create({
      data: {
        id: badUserId,
        name: 'Constraint User',
        email: `pg-constraint-${badUserId}@example.com`,
        passwordHash: 'placeholder-hash',
        accountType: 'standard',
      },
    });
    createdUserIds.push(badUserId);

    // Negative budget rejected by user_profiles_budget_chk
    await expect(
      prisma.userProfile.create({
        data: {
          userId: badUserId,
          defaultBudget: new Prisma.Decimal('-10.00'),
        },
      }),
    ).rejects.toThrow();

    // Unpaired latitude/longitude rejected by user_profiles_coords_pair_chk
    await expect(
      prisma.userProfile.create({
        data: {
          userId: badUserId,
          latitude: new Prisma.Decimal('12.971600'),
          longitude: null,
        },
      }),
    ).rejects.toThrow();
  });

  it('persists auth signup/login, enforces profile isolation, and provisions distinct eval users', async () => {
    const uniqueSuffix = crypto.randomUUID().slice(0, 8);
    const aliceEmail = `pg-alice-${uniqueSuffix}@example.com`;
    const bobEmail = `pg-bob-${uniqueSuffix}@example.com`;

    const alice = await request(app).post('/api/auth/signup').send({
      name: 'PG Alice',
      email: aliceEmail,
      password: 'StrongPassword123!',
    });
    expect(alice.status).toBe(201);
    createdUserIds.push(alice.body.user.id as string);

    const bob = await request(app).post('/api/auth/signup').send({
      name: 'PG Bob',
      email: bobEmail,
      password: 'StrongPassword123!',
    });
    expect(bob.status).toBe(201);
    createdUserIds.push(bob.body.user.id as string);

    const patchAlice = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${alice.body.token}`)
      .send({ city: 'Bengaluru', diet: 'jain', allergens: ['peanuts'], defaultBudget: 425.5 });
    expect(patchAlice.status).toBe(200);

    const bobProfile = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${bob.body.token}`);
    expect(bobProfile.status).toBe(200);
    expect(bobProfile.body.profile.city).toBeNull();
    expect(bobProfile.body.profile.diet).toBe('veg');

    const evalPayload = {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    };
    const e1 = await request(app).post('/api/eval/token').send(evalPayload);
    const e2 = await request(app).post('/api/eval/token').send(evalPayload);
    expect(e1.status).toBe(200);
    expect(e2.status).toBe(200);
    expect(Object.keys(e1.body)).toEqual(['token']);
    expect(Object.keys(e2.body)).toEqual(['token']);

    const e1Me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${e1.body.token}`);
    const e2Me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${e2.body.token}`);
    createdUserIds.push(e1Me.body.user.id as string, e2Me.body.user.id as string);
    expect(e1Me.body.user.id).not.toBe(e2Me.body.user.id);
    expect(e1Me.body.profile.locationSource).toBe('city_default');
  });

  it('seeds dataset twice idempotently with 120 restaurants and 3,000 dishes', async () => {
    const run1 = await seedDatabase(prisma);
    const run2 = await seedDatabase(prisma);

    expect(run1.restaurantsUpserted).toBe(120);
    expect(run1.dishesUpserted).toBe(3000);
    expect(run2.restaurantsUpserted).toBe(120);
    expect(run2.dishesUpserted).toBe(3000);

    const [restaurantCount, dishCount, closedCount] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
      prisma.restaurant.count({ where: { isOpen: false } }),
    ]);

    expect(restaurantCount).toBe(120);
    expect(dishCount).toBe(3000);
    expect(closedCount).toBe(9);
  });
});
