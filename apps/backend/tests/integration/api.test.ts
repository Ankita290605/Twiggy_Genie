import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { CITY_CENTER_COORDINATES } from '../../src/shared/constants/domain.js';
import { InMemoryPrisma } from '../helpers/in-memory-prisma.js';

function createTestHarness(options?: { checkDatabase?: () => Promise<void> }) {
  const env = parseEnv(process.env);
  const db = new InMemoryPrisma();
  const { app, tokenService, authService } = createApp({
    env,
    prisma: db.client,
    checkDatabase: options?.checkDatabase ?? (async () => undefined),
    enableRateLimiting: false,
  });
  return { app, db, env, tokenService, authService };
}

describe('HTTP API integration tests (mocked in-memory persistence)', () => {
  let harness: ReturnType<typeof createTestHarness>;

  beforeEach(() => {
    harness = createTestHarness();
  });

  describe('GET /api/health', () => {
    it('reports ok when database is reachable', async () => {
      const res = await request(harness.app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('connected');
      expect(res.body.timestamp).toBeTypeOf('string');
    });

    it('reports 503 degraded without leaking internal error details when database fails', async () => {
      const degraded = createTestHarness({
        checkDatabase: async () => {
          throw new Error('postgresql://secret:password@internal-host:5432/db');
        },
      });
      const res = await request(degraded.app).get('/api/health');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('degraded');
      expect(res.body.database).toBe('unavailable');
      expect(JSON.stringify(res.body)).not.toContain('secret');
      expect(JSON.stringify(res.body)).not.toContain('internal-host');
    });
  });

  describe('Authentication endpoints', () => {
    it('signs up a user, normalizes email, omits password hash, and leaves delivery address null', async () => {
      const res = await request(harness.app).post('/api/auth/signup').send({
        name: 'Asha Rao',
        email: '  Asha.Rao@Example.COM ',
        password: 'StrongPassword123!',
      });

      expect(res.status).toBe(201);
      expect(res.body.token).toBeTypeOf('string');
      expect(res.body.user.email).toBe('asha.rao@example.com');
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.user.password_hash).toBeUndefined();
      expect(res.body.profile.deliveryAddress).toBeNull();
      expect(res.body.profile.city).toBeNull();
      expect(res.body.profile.latitude).toBeNull();
      expect(res.body.profile.longitude).toBeNull();
      expect(res.body.profile.locationSource).toBeNull();
      expect(harness.db.users.size).toBe(1);
      expect(harness.db.profiles.size).toBe(1);
    });

    it('rejects duplicate email addresses after normalization', async () => {
      await request(harness.app).post('/api/auth/signup').send({
        name: 'First',
        email: 'dup@example.com',
        password: 'StrongPassword123!',
      });

      const dup = await request(harness.app).post('/api/auth/signup').send({
        name: 'Second',
        email: '  DUP@example.com ',
        password: 'AnotherPassword123!',
      });

      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('rejects invalid email, short passwords, whitespace-only passwords, and passwords exceeding bcrypt 72-byte limit', async () => {
      const badEmail = await request(harness.app).post('/api/auth/signup').send({
        name: 'Bad',
        email: 'not-an-email',
        password: 'StrongPassword123!',
      });
      expect(badEmail.status).toBe(400);

      const shortPass = await request(harness.app).post('/api/auth/signup').send({
        name: 'Bad',
        email: 'short@example.com',
        password: 'short',
      });
      expect(shortPass.status).toBe(400);

      const whitespacePass = await request(harness.app).post('/api/auth/signup').send({
        name: 'Bad',
        email: 'space@example.com',
        password: '        ',
      });
      expect(whitespacePass.status).toBe(400);

      const longPass = await request(harness.app).post('/api/auth/signup').send({
        name: 'Bad',
        email: 'long@example.com',
        password: 'x'.repeat(73),
      });
      expect(longPass.status).toBe(400);
    });

    it('preserves leading and trailing spaces in legitimate passwords without trimming', async () => {
      const rawPassword = '  StrongPass123!  ';
      const signup = await request(harness.app).post('/api/auth/signup').send({
        name: 'Spaces Allowed',
        email: 'spaces-allowed@example.com',
        password: rawPassword,
      });
      expect(signup.status).toBe(201);

      const trimmedLogin = await request(harness.app).post('/api/auth/login').send({
        email: 'spaces-allowed@example.com',
        password: rawPassword.trim(),
      });
      expect(trimmedLogin.status).toBe(401);

      const exactLogin = await request(harness.app).post('/api/auth/login').send({
        email: 'spaces-allowed@example.com',
        password: rawPassword,
      });
      expect(exactLogin.status).toBe(200);
    });

    it('supports pre-warming the dummy password hash used on missing/eval logins', async () => {
      await expect(harness.authService.warmUp()).resolves.toBeUndefined();
    });

    it('logs in with valid credentials and rejects incorrect password with generic error', async () => {
      await request(harness.app).post('/api/auth/signup').send({
        name: 'Vikram',
        email: 'vikram@example.com',
        password: 'CorrectPassword123!',
      });

      const ok = await request(harness.app).post('/api/auth/login').send({
        email: '  VIKRAM@example.com ',
        password: 'CorrectPassword123!',
      });
      expect(ok.status).toBe(200);
      expect(ok.body.token).toBeTypeOf('string');
      expect(ok.body.user.passwordHash).toBeUndefined();

      const wrongPass = await request(harness.app).post('/api/auth/login').send({
        email: 'vikram@example.com',
        password: 'WrongPassword123!',
      });
      const unknownEmail = await request(harness.app).post('/api/auth/login').send({
        email: 'missing@example.com',
        password: 'WrongPassword123!',
      });

      expect(wrongPass.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPass.body.error.message).toBe(unknownEmail.body.error.message);
    });

    it('rejects evaluation accounts on /api/auth/login', async () => {
      await request(harness.app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      });

      const evalUser = Array.from(harness.db.users.values())[0];
      expect(evalUser?.accountType).toBe('eval');

      const loginAttempt = await request(harness.app).post('/api/auth/login').send({
        email: evalUser?.email,
        password: '!disabled:eval',
      });
      expect(loginAttempt.status).toBe(401);
      expect(loginAttempt.body.error.message).toBe('Invalid email or password.');
    });

    it('rejects missing, invalid, and expired bearer tokens on /api/auth/me', async () => {
      const missing = await request(harness.app).get('/api/auth/me');
      expect(missing.status).toBe(401);

      const invalid = await request(harness.app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not-a-real-jwt');
      expect(invalid.status).toBe(401);

      const expiredToken = jwt.sign(
        { accountType: 'standard' },
        harness.env.JWT_SECRET,
        {
          algorithm: 'HS256',
          issuer: harness.env.JWT_ISSUER,
          audience: harness.env.JWT_AUDIENCE,
          subject: '00000000-0000-0000-0000-000000000001',
          jwtid: 'expired-jti',
          expiresIn: -30,
        },
      );
      const expired = await request(harness.app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expired.status).toBe(401);
      expect(expired.body.error.code).toBe('TOKEN_EXPIRED');
    });

    it('returns authenticated user and profile from GET /api/auth/me', async () => {
      const signup = await request(harness.app).post('/api/auth/signup').send({
        name: 'Me User',
        email: 'me@example.com',
        password: 'StrongPassword123!',
      });

      const me = await request(harness.app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${signup.body.token}`);

      expect(me.status).toBe(200);
      expect(me.body.user.id).toBe(signup.body.user.id);
      expect(me.body.user.passwordHash).toBeUndefined();
      expect(me.body.profile.userId).toBe(signup.body.user.id);
    });
  });

  describe('Profile endpoints', () => {
    it('retrieves and updates the authenticated user profile with normalization', async () => {
      const signup = await request(harness.app).post('/api/auth/signup').send({
        name: 'Priya',
        email: 'priya@example.com',
        password: 'StrongPassword123!',
      });
      const token = signup.body.token as string;

      const getRes = await request(harness.app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${token}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.profile.userId).toBe(signup.body.user.id);

      const patchRes = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          deliveryAddress: '42 MG Road, Indiranagar',
          city: 'Bangalore',
          latitude: 12.9784,
          longitude: 77.6408,
          diet: 'jain',
          allergens: ['peanuts', 'milk', 'peanut'],
          defaultBudget: 450.5,
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.profile.city).toBe('Bengaluru');
      expect(patchRes.body.profile.diet).toBe('jain');
      expect(patchRes.body.profile.allergens).toEqual(['peanut', 'dairy']);
      expect(patchRes.body.profile.defaultBudget).toBe(450.5);
      expect(patchRes.body.profile.latitude).toBe(12.9784);
      expect(patchRes.body.profile.longitude).toBe(77.6408);
      expect(patchRes.body.profile.locationSource).toBe('user');
    });

    it('rejects invalid diet, city, budget, coordinates, unknown allergens, and mass-assignment', async () => {
      const signup = await request(harness.app).post('/api/auth/signup').send({
        name: 'Validator User',
        email: 'validator@example.com',
        password: 'StrongPassword123!',
      });
      const token = signup.body.token as string;

      const badCases = [
        { diet: 'vegan' },
        { city: 'Jaipur' },
        { defaultBudget: -50 },
        { defaultBudget: 12.345 },
        { latitude: 120, longitude: 77 },
        { latitude: 12.97 },
        { allergens: ['sesame'] },
        { userId: '00000000-0000-0000-0000-000000000099' },
        { accountType: 'admin' },
        { locationSource: 'user' },
        {},
      ];

      for (const payload of badCases) {
        const res = await request(harness.app)
          .patch('/api/profile')
          .set('Authorization', `Bearer ${token}`)
          .send(payload);
        expect(res.status).toBe(400);
      }
    });

    it('enforces user isolation between accounts', async () => {
      const alice = await request(harness.app).post('/api/auth/signup').send({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'StrongPassword123!',
      });
      const bob = await request(harness.app).post('/api/auth/signup').send({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'StrongPassword123!',
      });

      await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${alice.body.token}`)
        .send({ city: 'Mumbai', diet: 'nonveg', defaultBudget: 900 });

      const bobProfile = await request(harness.app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${bob.body.token}`);

      expect(bobProfile.status).toBe(200);
      expect(bobProfile.body.profile.city).toBeNull();
      expect(bobProfile.body.profile.diet).toBe('veg');
      expect(bobProfile.body.profile.defaultBudget).toBeNull();
    });

    it('keeps city, coordinates, and locationSource consistent across city transitions', async () => {
      // 1. Eval account changing city without coordinates recomputes city_default coordinates.
      const evalRes = await request(harness.app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      });
      const evalToken = evalRes.body.token as string;

      const evalMoved = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${evalToken}`)
        .send({ city: 'Mumbai' });
      expect(evalMoved.status).toBe(200);
      expect(evalMoved.body.profile.city).toBe('Mumbai');
      expect(evalMoved.body.profile.latitude).toBe(CITY_CENTER_COORDINATES.Mumbai.lat);
      expect(evalMoved.body.profile.longitude).toBe(CITY_CENTER_COORDINATES.Mumbai.lng);
      expect(evalMoved.body.profile.locationSource).toBe('city_default');

      // 2. Eval account supplying explicit coords switches locationSource to 'user'.
      const evalExplicit = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${evalToken}`)
        .send({ latitude: 19.0728, longitude: 72.8826 });
      expect(evalExplicit.status).toBe(200);
      expect(evalExplicit.body.profile.locationSource).toBe('user');

      // 3. Once locationSource is 'user', changing city without coords invalidates stale coords.
      const evalMovedAgain = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${evalToken}`)
        .send({ city: 'Pune' });
      expect(evalMovedAgain.status).toBe(200);
      expect(evalMovedAgain.body.profile.city).toBe('Pune');
      expect(evalMovedAgain.body.profile.latitude).toBeNull();
      expect(evalMovedAgain.body.profile.longitude).toBeNull();
      expect(evalMovedAgain.body.profile.locationSource).toBeNull();

      // 4. Normal user: alias for the same city keeps coords; new city without coords clears them.
      const userRes = await request(harness.app).post('/api/auth/signup').send({
        name: 'Mover',
        email: 'mover@example.com',
        password: 'StrongPassword123!',
      });
      const userToken = userRes.body.token as string;

      await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ city: 'Bengaluru', latitude: 12.9784, longitude: 77.6408 });

      const sameCityAlias = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ city: 'Bangalore' });
      expect(sameCityAlias.status).toBe(200);
      expect(sameCityAlias.body.profile.city).toBe('Bengaluru');
      expect(sameCityAlias.body.profile.latitude).toBe(12.9784);
      expect(sameCityAlias.body.profile.longitude).toBe(77.6408);
      expect(sameCityAlias.body.profile.locationSource).toBe('user');

      const newCityNoCoords = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ city: 'Delhi' });
      expect(newCityNoCoords.status).toBe(200);
      expect(newCityNoCoords.body.profile.city).toBe('Delhi');
      expect(newCityNoCoords.body.profile.latitude).toBeNull();
      expect(newCityNoCoords.body.profile.longitude).toBeNull();
      expect(newCityNoCoords.body.profile.locationSource).toBeNull();

      // 5. New city WITH explicit coordinates saves new coordinates and 'user' source.
      const newCityWithCoords = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ city: 'Chennai', latitude: 13.0827, longitude: 80.2707 });
      expect(newCityWithCoords.status).toBe(200);
      expect(newCityWithCoords.body.profile.city).toBe('Chennai');
      expect(newCityWithCoords.body.profile.latitude).toBe(13.0827);
      expect(newCityWithCoords.body.profile.longitude).toBe(80.2707);
      expect(newCityWithCoords.body.profile.locationSource).toBe('user');

      // 6. Clearing city clears coordinates and locationSource to maintain consistency.
      const clearCity = await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ city: null });
      expect(clearCity.status).toBe(200);
      expect(clearCity.body.profile.city).toBeNull();
      expect(clearCity.body.profile.latitude).toBeNull();
      expect(clearCity.body.profile.longitude).toBeNull();
      expect(clearCity.body.profile.locationSource).toBeNull();
    });
  });

  describe('POST /api/eval/token', () => {
    it('matches the exact response contract and persists city_default coordinates', async () => {
      const res = await request(harness.app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: ['peanuts'],
        city: 'Bangalore',
        budget: 500,
      });

      expect(res.status).toBe(200);
      expect(Object.keys(res.body)).toEqual(['token']);
      expect(res.body.token).toBeTypeOf('string');

      const me = await request(harness.app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${res.body.token}`);

      expect(me.status).toBe(200);
      expect(me.body.user.accountType).toBe('eval');
      expect(me.body.profile.diet).toBe('veg');
      expect(me.body.profile.allergens).toEqual(['peanut']);
      expect(me.body.profile.city).toBe('Bengaluru');
      expect(me.body.profile.defaultBudget).toBe(500);
      expect(me.body.profile.latitude).toBe(CITY_CENTER_COORDINATES.Bengaluru.lat);
      expect(me.body.profile.longitude).toBe(CITY_CENTER_COORDINATES.Bengaluru.lng);
      expect(me.body.profile.locationSource).toBe('city_default');
    });

    it('supports all four diet categories', async () => {
      for (const diet of ['veg', 'jain', 'eggetarian', 'nonveg']) {
        const res = await request(harness.app).post('/api/eval/token').send({
          diet,
          allergens: [],
          city: 'Pune',
          budget: 400,
        });
        expect(res.status).toBe(200);
        expect(Object.keys(res.body)).toEqual(['token']);

        const profileRes = await request(harness.app)
          .get('/api/profile')
          .set('Authorization', `Bearer ${res.body.token}`);
        expect(profileRes.body.profile.diet).toBe(diet);
      }
    });

    it('creates distinct isolated user accounts for identical repeated requests', async () => {
      const payload = {
        diet: 'jain',
        allergens: ['peanut'],
        city: 'Hyderabad',
        budget: 600,
      };

      const r1 = await request(harness.app).post('/api/eval/token').send(payload);
      const r2 = await request(harness.app).post('/api/eval/token').send(payload);

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r1.body.token).not.toBe(r2.body.token);

      const p1Before = await request(harness.app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${r1.body.token}`);
      const p2Before = await request(harness.app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${r2.body.token}`);
      expect(p1Before.body.profile.userId).not.toBe(p2Before.body.profile.userId);

      // Modifying user 1 must not affect user 2.
      await request(harness.app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${r1.body.token}`)
        .send({ defaultBudget: 999 });

      const p2After = await request(harness.app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${r2.body.token}`);
      expect(p2After.body.profile.defaultBudget).toBe(600);
    });

    it('rejects invalid eval token requests and unexpected extra fields', async () => {
      const invalidCases = [
        { diet: 'keto', allergens: [], city: 'Bengaluru', budget: 500 },
        { diet: 'veg', allergens: ['sesame'], city: 'Bengaluru', budget: 500 },
        { diet: 'veg', allergens: [], city: 'Kolkata', budget: 500 },
        { diet: 'veg', allergens: [], city: 'Bengaluru', budget: -10 },
        { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500, isAdmin: true },
      ];

      for (const payload of invalidCases) {
        const res = await request(harness.app).post('/api/eval/token').send(payload);
        expect(res.status).toBe(400);
      }
    });
  });

  describe('Request error handling and proxy-aware rate limiting', () => {
    it('maps oversized JSON payloads to 413 PAYLOAD_TOO_LARGE without leaking internals', async () => {
      const res = await request(harness.app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru',
        budget: 500,
        pad: 'x'.repeat(120 * 1024),
      });

      expect(res.status).toBe(413);
      expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
      expect(res.body.error.stack).toBeUndefined();
    });

    it('preserves 400 INVALID_JSON handling for malformed JSON bodies', async () => {
      const res = await request(harness.app)
        .post('/api/eval/token')
        .set('Content-Type', 'application/json')
        .send('{ invalid json');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_JSON');
    });

    it('ignores spoofed X-Forwarded-For headers when TRUST_PROXY is false', async () => {
      const env = parseEnv({
        ...process.env,
        TRUST_PROXY: 'false',
        AUTH_RATE_LIMIT_WINDOW_MS: '60000',
        AUTH_RATE_LIMIT_MAX: '2',
      });
      const db = new InMemoryPrisma();
      const { app } = createApp({
        env,
        prisma: db.client,
        checkDatabase: async () => undefined,
        enableRateLimiting: true,
      });

      const r1 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.10')
        .send({ email: 'a@example.com', password: 'wrong' });
      const r2 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.11')
        .send({ email: 'a@example.com', password: 'wrong' });
      const r3 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.12')
        .send({ email: 'a@example.com', password: 'wrong' });

      expect([r1.status, r2.status, r3.status]).toEqual([401, 401, 429]);
    });

    it('assigns independent rate-limit buckets per client behind 1 trusted proxy hop and ignores leftmost spoofed IPs', async () => {
      const env = parseEnv({
        ...process.env,
        TRUST_PROXY: '1',
        AUTH_RATE_LIMIT_WINDOW_MS: '60000',
        AUTH_RATE_LIMIT_MAX: '2',
      });
      const db = new InMemoryPrisma();
      const { app } = createApp({
        env,
        prisma: db.client,
        checkDatabase: async () => undefined,
        enableRateLimiting: true,
      });

      // Client A behind trusted proxy (spoofed leftmost IP changes each time, rightmost stays 203.0.113.1)
      const a1 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '198.51.100.1, 203.0.113.1')
        .send({ email: 'a@example.com', password: 'wrong' });
      const a2 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '198.51.100.2, 203.0.113.1')
        .send({ email: 'a@example.com', password: 'wrong' });
      const a3 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '198.51.100.3, 203.0.113.1')
        .send({ email: 'a@example.com', password: 'wrong' });

      // Client B behind trusted proxy gets an independent bucket.
      const b1 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.2')
        .send({ email: 'b@example.com', password: 'wrong' });

      expect([a1.status, a2.status, a3.status]).toEqual([401, 401, 429]);
      expect(b1.status).toBe(401);
    });
  });
});
