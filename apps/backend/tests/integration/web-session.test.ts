import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { InMemoryPrisma } from '../helpers/in-memory-prisma.js';

describe('browser session transport (mocked persistence)', () => {
  it('sets an HttpOnly cookie without returning a JWT and restores the session', async () => {
    const env = parseEnv(process.env);
    const db = new InMemoryPrisma();
    const { app } = createApp({ env, prisma: db.client, checkDatabase: async () => undefined, enableRateLimiting: false });
    const origin = env.corsOrigins[0]!;
    const agent = request.agent(app);
    const signup = await agent.post('/api/auth/web/signup').set('Origin', origin).send({ name: 'Browser User', email: 'browser@example.com', password: 'StrongPassword123!' });
    expect(signup.status).toBe(201);
    expect(signup.body.data.user.email).toBe('browser@example.com');
    expect(JSON.stringify(signup.body)).not.toContain('token');
    const cookieAttributes = signup.headers['set-cookie']?.[0]?.split(';').slice(1).join(';') ?? '';
    expect(cookieAttributes).toContain('HttpOnly');
    expect(cookieAttributes).toContain('SameSite=Strict');
    expect(cookieAttributes).toContain('Max-Age=3600');
    expect(cookieAttributes).not.toContain('Secure');
    expect(signup.headers['cache-control']).toBe('no-store');
    const restored = await agent.get('/api/auth/me');
    expect(restored.status).toBe(200);
    const rejected = await agent.patch('/api/profile').send({ diet: 'jain' });
    expect(rejected.status).toBe(403);
    const allowed = await agent.patch('/api/profile').set('Origin', origin).send({ diet: 'jain' });
    expect(allowed.status).toBe(200);
    const mcp = await agent.post('/mcp').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(mcp.status).toBe(401);
    const logout = await agent.post('/api/auth/web/logout').set('Origin', origin);
    expect(logout.status).toBe(204);
    expect(logout.headers['set-cookie']?.[0]?.split(';').slice(1).join(';')).toContain('Expires=Thu, 01 Jan 1970');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects a browser sign-in from an unapproved origin', async () => {
    const env = parseEnv(process.env);
    const { app } = createApp({ env, prisma: new InMemoryPrisma().client, checkDatabase: async () => undefined, enableRateLimiting: false });
    const response = await request(app).post('/api/auth/web/signup').set('Origin', 'https://untrusted.example').send({ name: 'No', email: 'no@example.com', password: 'StrongPassword123!' });
    expect(response.status).toBe(403);
  });

  it('rejects mixed credentials and a signed token after its account is deleted', async () => {
    const env = parseEnv(process.env);
    const db = new InMemoryPrisma();
    const { app, tokenService } = createApp({ env, prisma: db.client, checkDatabase: async () => undefined, enableRateLimiting: false });
    const agent = request.agent(app);
    const origin = env.corsOrigins[0]!;
    const signup = await agent.post('/api/auth/web/signup').set('Origin', origin).send({ name: 'Browser User', email: 'mixed@example.com', password: 'StrongPassword123!' });
    const userId = signup.body.data.user.id as string;
    const token = tokenService.signAccessToken({ userId, accountType: 'standard' });
    const mixed = await agent.get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(mixed.status).toBe(401);
    expect(mixed.body.error.code).toBe('MULTIPLE_CREDENTIALS');
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(200);
    db.users.delete(userId);
    db.profiles.delete(userId);
    const deleted = await request(app).get('/api/orders').set('Authorization', `Bearer ${token}`);
    expect(deleted.status).toBe(401);
    expect(deleted.body.error.code).toBe('ACCOUNT_UNAVAILABLE');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('supports explicit HTTPS cross-site cookie deployment with credentialed CORS', async () => {
    const env = parseEnv({ ...process.env, NODE_ENV: 'production', CORS_ORIGIN: 'https://frontend.example', WEB_SESSION_SAME_SITE: 'none', GENIE_MCP_URL: 'https://backend.example/mcp' });
    const { app } = createApp({ env, prisma: new InMemoryPrisma().client, checkDatabase: async () => undefined, enableRateLimiting: false });
    const origin = 'https://frontend.example';
    const signup = await request(app).post('/api/auth/web/signup').set('Origin', origin).send({ name: 'Browser User', email: 'crosssite@example.com', password: 'StrongPassword123!' });
    expect(signup.status).toBe(201);
    const cookieAttributes = signup.headers['set-cookie']?.[0]?.split(';').slice(1).join(';') ?? '';
    expect(cookieAttributes).toContain('Secure');
    expect(cookieAttributes).toContain('SameSite=None');
    expect(signup.headers['access-control-allow-origin']).toBe(origin);
    expect(signup.headers['access-control-allow-credentials']).toBe('true');
    const blocked = await request(app).post('/api/auth/web/login').set('Origin', 'https://evil.example').send({ email: 'crosssite@example.com', password: 'StrongPassword123!' });
    expect(blocked.status).toBe(403);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    expect(() => parseEnv({ ...process.env, NODE_ENV: 'development', WEB_SESSION_SAME_SITE: 'none' })).toThrow();
    expect(() => parseEnv({ ...process.env, NODE_ENV: 'production', CORS_ORIGIN: 'http://frontend.example', WEB_SESSION_SAME_SITE: 'none' })).toThrow();
  });

  it('supports a secure same-origin production proxy without caching private API responses', async () => {
    const origin = 'https://frontend.example';
    const env = parseEnv({ ...process.env, NODE_ENV: 'production', CORS_ORIGIN: origin, WEB_SESSION_SAME_SITE: 'strict', TRUST_PROXY: '1' });
    const { app } = createApp({ env, prisma: new InMemoryPrisma().client, checkDatabase: async () => undefined, enableRateLimiting: false });
    const signup = await request(app).post('/api/auth/web/signup').set('Origin', origin).send({ name: 'Proxy User', email: 'proxy@example.com', password: 'StrongPassword123!' });
    expect(signup.status).toBe(201);
    const cookie = signup.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api');
    expect(cookie).not.toContain('Domain=');
    const session = cookie.split(';')[0]!;
    const me = await request(app).get('/api/auth/me').set('Cookie', session);
    expect(me.status).toBe(200);
    expect(me.headers['cache-control']).toBe('private, no-store');
    expect((await request(app).patch('/api/profile').set('Cookie', session).set('Origin', origin).send({ diet: 'jain' })).status).toBe(200);
    expect((await request(app).patch('/api/profile').set('Cookie', session).set('Origin', 'https://evil.example').send({ diet: 'veg' })).status).toBe(403);
  });
});
