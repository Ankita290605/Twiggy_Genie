import { z } from 'zod';
import { loadRootEnv } from './load-env.js';

// Single environment-loading strategy:
// Load repo-root .env if present (never overriding already-set process env vars).
loadRootEnv();

const TRUST_PROXY_KEYWORDS = new Set(['loopback', 'linklocal', 'uniquelocal']);

export type TrustProxyValue = boolean | number | string;

export function parseTrustProxy(raw: string): TrustProxyValue {
  const normalized = raw.trim().toLowerCase();

  if (normalized === 'false' || normalized === '0') {
    return false;
  }

  if (normalized === 'true') {
    throw new Error(
      'TRUST_PROXY=true is disallowed because it trusts spoofed headers from any client. Use a hop count (e.g. 1), "loopback", "linklocal", "uniquelocal", or "false".',
    );
  }

  if (/^\d+$/.test(normalized)) {
    const hops = Number.parseInt(normalized, 10);
    if (hops >= 1 && hops <= 10) {
      return hops;
    }
    throw new Error('TRUST_PROXY hop count must be an integer between 1 and 10.');
  }

  if (TRUST_PROXY_KEYWORDS.has(normalized)) {
    return normalized;
  }

  throw new Error(
    `Invalid TRUST_PROXY value "${raw}". Allowed values: "false", hop count 1-10, "loopback", "linklocal", or "uniquelocal".`,
  );
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  TRUST_PROXY: z.string().trim().default('false'),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string',
    ),
  DIRECT_URL: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined))
    .refine(
      (val) => !val || val.startsWith('postgresql://') || val.startsWith('postgres://'),
      'DIRECT_URL must be a PostgreSQL connection string when provided',
    ),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z
    .string()
    .trim()
    .regex(/^\d+(s|m|h|d)$/, 'JWT_EXPIRES_IN must be a duration such as 15m, 1h, 24h, or 7d')
    .default('24h'),
  JWT_ISSUER: z.string().trim().min(1).default('twiggy-genie-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('twiggy-genie-clients'),
  CORS_ORIGIN: z.string().trim().optional(),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  EVAL_TOKEN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  EVAL_TOKEN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  MCP_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  MCP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  DELIVERY_SPEED_KMH: z.coerce.number().finite().positive().max(200).default(20),
  ORDER_SIMULATOR_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  ORDER_SIMULATOR_POLL_MS: z.coerce.number().int().min(100).max(60000).default(5000),
  ORDER_SIMULATOR_BATCH_SIZE: z.coerce.number().int().min(1).max(200).default(50),
  ORDER_ACCEPTED_SECONDS: z.coerce.number().int().min(1).default(15),
  ORDER_PREPARING_SECONDS: z.coerce.number().int().min(2).default(30),
  ORDER_OUT_FOR_DELIVERY_SECONDS: z.coerce.number().int().min(3).default(90),
  ORDER_DELIVERED_SECONDS: z.coerce.number().int().min(4).default(150),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, 'TRUST_PROXY' | 'CORS_ORIGIN'> & {
  trustProxy: TrustProxyValue;
  corsOrigins: string[];
};

let cachedEnv: AppEnv | null = null;

export function parseEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  const trustProxy = parseTrustProxy(result.data.TRUST_PROXY);
  if (!(result.data.ORDER_ACCEPTED_SECONDS < result.data.ORDER_PREPARING_SECONDS && result.data.ORDER_PREPARING_SECONDS < result.data.ORDER_OUT_FOR_DELIVERY_SECONDS && result.data.ORDER_OUT_FOR_DELIVERY_SECONDS < result.data.ORDER_DELIVERED_SECONDS)) {
    throw new Error('Order simulation offsets must increase: accepted < preparing < out for delivery < delivered.');
  }

  const rawCors =
    result.data.CORS_ORIGIN !== undefined
      ? result.data.CORS_ORIGIN
      : result.data.NODE_ENV === 'production'
        ? ''
        : 'http://localhost:5173';

  const corsOrigins = rawCors
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (corsOrigins.includes('*')) {
    throw new Error('CORS_ORIGIN cannot contain wildcard "*" when credentials are enabled.');
  }

  for (const origin of corsOrigins) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Invalid protocol for origin "${origin}".`);
      }
    } catch {
      throw new Error(`Invalid CORS_ORIGIN entry "${origin}". Must be an http(s) origin URL.`);
    }
  }

  if (result.data.NODE_ENV === 'production') {
    if (corsOrigins.length === 0) {
      throw new Error(
        'CORS_ORIGIN must be explicitly configured with at least one HTTPS/HTTP origin in production.',
      );
    }
    if (corsOrigins.every(isLocalhostOrigin)) {
      throw new Error(
        'CORS_ORIGIN must not contain only localhost origins in production.',
      );
    }
  }

  const { TRUST_PROXY: _trustProxyRaw, CORS_ORIGIN: _corsRaw, ...rest } = result.data;

  return {
    ...rest,
    trustProxy,
    corsOrigins,
  };
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
