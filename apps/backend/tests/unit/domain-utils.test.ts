import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { TokenService } from '../../src/modules/auth/token.service.js';
import { AppError } from '../../src/shared/errors/app-error.js';
import {
  areValidCoordinates,
  isDishCompatibleWithDiet,
  isDishSafeForAllergens,
  isValidMonetaryAmount,
  normalizeAllergen,
  normalizeAllergens,
  normalizeCity,
  normalizeEmail,
  normalizeUserDiet,
  toMoneyString,
} from '../../src/shared/utils/domain.js';

describe('domain utilities', () => {
  describe('normalizeEmail', () => {
    it('trims and lowercases emails', () => {
      expect(normalizeEmail('  User.Name@Example.COM ')).toBe('user.name@example.com');
    });
  });

  describe('normalizeCity', () => {
    it('normalizes supported cities and aliases', () => {
      expect(normalizeCity('Bangalore')).toBe('Bengaluru');
      expect(normalizeCity('  bengaluru  ')).toBe('Bengaluru');
      expect(normalizeCity('BLR')).toBe('Bengaluru');
      expect(normalizeCity('Bombay')).toBe('Mumbai');
      expect(normalizeCity('New Delhi')).toBe('Delhi');
      expect(normalizeCity('madras')).toBe('Chennai');
      expect(normalizeCity('HYD')).toBe('Hyderabad');
      expect(normalizeCity('Poona')).toBe('Pune');
    });

    it('rejects unsupported cities with AppError', () => {
      expect(() => normalizeCity('Kolkata')).toThrow(AppError);
      expect(() => normalizeCity('')).toThrow(AppError);
    });
  });

  describe('normalizeUserDiet', () => {
    it('normalizes supported diets and aliases', () => {
      expect(normalizeUserDiet('veg')).toBe('veg');
      expect(normalizeUserDiet('Vegetarian')).toBe('veg');
      expect(normalizeUserDiet('non-veg')).toBe('nonveg');
      expect(normalizeUserDiet('jain')).toBe('jain');
      expect(normalizeUserDiet('Eggetarian')).toBe('eggetarian');
    });

    it('rejects unsupported diets', () => {
      expect(() => normalizeUserDiet('keto')).toThrow(AppError);
    });
  });

  describe('allergen normalization', () => {
    it('normalizes canonical allergens and aliases', () => {
      expect(normalizeAllergen('peanuts')).toBe('peanut');
      expect(normalizeAllergen('Peanut')).toBe('peanut');
      expect(normalizeAllergen('Tree Nuts')).toBe('tree_nut');
      expect(normalizeAllergen('tree-nut')).toBe('tree_nut');
      expect(normalizeAllergen('milk')).toBe('dairy');
      expect(normalizeAllergen('soya')).toBe('soy');
      expect(normalizeAllergen('eggs')).toBe('egg');
      expect(normalizeAllergen('prawns')).toBe('shellfish');
      expect(normalizeAllergen('wheat')).toBe('gluten');
    });

    it('deduplicates valid allergens while preserving order', () => {
      expect(normalizeAllergens(['peanuts', 'PEANUT', 'milk', 'tree nuts'])).toEqual([
        'peanut',
        'dairy',
        'tree_nut',
      ]);
    });

    it('rejects unknown allergens instead of discarding them', () => {
      expect(() => normalizeAllergens(['peanut', 'sesame'])).toThrow(/sesame/i);
      expect(() => normalizeAllergen('mustard')).toThrow(AppError);
    });
  });

  describe('isDishCompatibleWithDiet', () => {
    it('enforces veg strictly', () => {
      expect(isDishCompatibleWithDiet('veg', { vegType: 'veg', jainFriendly: false })).toBe(true);
      expect(isDishCompatibleWithDiet('veg', { vegType: 'veg', jainFriendly: true })).toBe(true);
      expect(isDishCompatibleWithDiet('veg', { vegType: 'egg', jainFriendly: false })).toBe(false);
      expect(isDishCompatibleWithDiet('veg', { vegType: 'nonveg', jainFriendly: false })).toBe(
        false,
      );
    });

    it('enforces jain strictly (veg AND jainFriendly)', () => {
      expect(isDishCompatibleWithDiet('jain', { vegType: 'veg', jainFriendly: true })).toBe(true);
      expect(isDishCompatibleWithDiet('jain', { vegType: 'veg', jainFriendly: false })).toBe(false);
      expect(isDishCompatibleWithDiet('jain', { vegType: 'egg', jainFriendly: true })).toBe(false);
      expect(isDishCompatibleWithDiet('jain', { vegType: 'nonveg', jainFriendly: true })).toBe(
        false,
      );
    });

    it('enforces eggetarian (veg or egg)', () => {
      expect(isDishCompatibleWithDiet('eggetarian', { vegType: 'veg', jainFriendly: false })).toBe(
        true,
      );
      expect(isDishCompatibleWithDiet('eggetarian', { vegType: 'egg', jainFriendly: false })).toBe(
        true,
      );
      expect(
        isDishCompatibleWithDiet('eggetarian', { vegType: 'nonveg', jainFriendly: false }),
      ).toBe(false);
    });

    it('allows all dish types for nonveg', () => {
      expect(isDishCompatibleWithDiet('nonveg', { vegType: 'veg', jainFriendly: false })).toBe(
        true,
      );
      expect(isDishCompatibleWithDiet('nonveg', { vegType: 'egg', jainFriendly: false })).toBe(
        true,
      );
      expect(isDishCompatibleWithDiet('nonveg', { vegType: 'nonveg', jainFriendly: false })).toBe(
        true,
      );
    });
  });

  describe('isDishSafeForAllergens', () => {
    it('detects allergen conflicts after normalization', () => {
      expect(isDishSafeForAllergens(['peanuts'], ['peanut'])).toBe(false);
      expect(isDishSafeForAllergens(['milk'], ['dairy', 'gluten'])).toBe(false);
      expect(isDishSafeForAllergens(['peanut'], ['gluten'])).toBe(true);
      expect(isDishSafeForAllergens([], [])).toBe(true);
      expect(isDishSafeForAllergens([], ['peanut'])).toBe(true);
      expect(isDishSafeForAllergens([], ['peanuts'])).toBe(true);
      expect(isDishSafeForAllergens(['peanut'], [])).toBe(true);
    });

    it('throws for unknown user allergens even when dish has none', () => {
      expect(() => isDishSafeForAllergens(['sesame'], [])).toThrow(AppError);
    });

    it('fails closed when dish contains an unknown or invalid allergen even if user has no restrictions', () => {
      expect(isDishSafeForAllergens([], ['mystery'])).toBe(false);
      expect(isDishSafeForAllergens([], ['peanut', 'mystery'])).toBe(false);
      expect(isDishSafeForAllergens([], [''])).toBe(false);
      expect(isDishSafeForAllergens([], ['   '])).toBe(false);
      expect(isDishSafeForAllergens(['peanut'], ['unknown_allergen'])).toBe(false);
    });
  });

  describe('monetary validation', () => {
    it('accepts valid non-negative monetary values with up to 2 decimals', () => {
      expect(isValidMonetaryAmount(0)).toBe(true);
      expect(isValidMonetaryAmount(500)).toBe(true);
      expect(isValidMonetaryAmount(249.5)).toBe(true);
      expect(isValidMonetaryAmount(199.99)).toBe(true);
      expect(toMoneyString(300)).toBe('300.00');
      expect(toMoneyString(199.5)).toBe('199.50');
    });

    it('rejects negative, non-finite, scientific, and >2 decimal amounts', () => {
      expect(isValidMonetaryAmount(-1)).toBe(false);
      expect(isValidMonetaryAmount(Number.NaN)).toBe(false);
      expect(isValidMonetaryAmount(Number.POSITIVE_INFINITY)).toBe(false);
      expect(isValidMonetaryAmount(10.123)).toBe(false);
      expect(isValidMonetaryAmount(1e-7)).toBe(false);
      expect(() => toMoneyString(-10)).toThrow(AppError);
    });
  });

  describe('coordinate validation', () => {
    it('validates lat/lng bounds', () => {
      expect(areValidCoordinates(12.9716, 77.5946)).toBe(true);
      expect(areValidCoordinates(-90, -180)).toBe(true);
      expect(areValidCoordinates(90, 180)).toBe(true);
      expect(areValidCoordinates(91, 77)).toBe(false);
      expect(areValidCoordinates(12, 181)).toBe(false);
      expect(areValidCoordinates(Number.NaN, 77)).toBe(false);
    });
  });
});

describe('environment validation', () => {
  const validEnv = {
    NODE_ENV: 'test',
    PORT: '5000',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    JWT_SECRET: 'a-very-strong-secret-that-is-over-32-chars',
    JWT_EXPIRES_IN: '24h',
    CORS_ORIGIN: 'http://localhost:5173, https://app.example.com',
  };

  it('parses valid environment configuration and splits CORS origins', () => {
    const parsed = parseEnv(validEnv);
    expect(parsed.PORT).toBe(5000);
    expect(parsed.corsOrigins).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('fails fast when required values are missing or weak', () => {
    expect(() => parseEnv({ ...validEnv, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...validEnv, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => parseEnv({ ...validEnv, JWT_EXPIRES_IN: 'forever' })).toThrow(/JWT_EXPIRES_IN/);
  });

  it('validates TRUST_PROXY safely and rejects blind true', () => {
    expect(parseEnv(validEnv).trustProxy).toBe(false);
    expect(parseEnv({ ...validEnv, TRUST_PROXY: '0' }).trustProxy).toBe(false);
    expect(parseEnv({ ...validEnv, TRUST_PROXY: '1' }).trustProxy).toBe(1);
    expect(parseEnv({ ...validEnv, TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(parseEnv({ ...validEnv, TRUST_PROXY: 'loopback' }).trustProxy).toBe('loopback');
    expect(parseEnv({ ...validEnv, TRUST_PROXY: 'uniquelocal' }).trustProxy).toBe('uniquelocal');
    expect(() => parseEnv({ ...validEnv, TRUST_PROXY: 'true' })).toThrow(/disallowed/i);
    expect(() => parseEnv({ ...validEnv, TRUST_PROXY: '11' })).toThrow(/between 1 and 10/i);
    expect(() => parseEnv({ ...validEnv, TRUST_PROXY: 'invalid' })).toThrow(/Invalid TRUST_PROXY/i);
  });

  it('requires explicit non-localhost CORS origins in production and forbids wildcard', () => {
    expect(() =>
      parseEnv({ ...validEnv, NODE_ENV: 'production', CORS_ORIGIN: undefined }),
    ).toThrow(/CORS_ORIGIN/i);
    expect(() =>
      parseEnv({ ...validEnv, NODE_ENV: 'production', CORS_ORIGIN: 'http://localhost:5173' }),
    ).toThrow(/localhost/i);
    expect(() =>
      parseEnv({ ...validEnv, NODE_ENV: 'development', CORS_ORIGIN: '*' }),
    ).toThrow(/wildcard/i);

    const prod = parseEnv({
      ...validEnv,
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://genie.example.com',
    });
    expect(prod.corsOrigins).toEqual(['https://genie.example.com']);
  });
});

describe('TokenService', () => {
  const config = {
    secret: 'test-token-service-secret-at-least-32-characters',
    expiresIn: '1h',
    issuer: 'twiggy-genie-test',
    audience: 'twiggy-genie-clients-test',
  };

  it('signs and verifies access tokens with unique jti claims', () => {
    const service = new TokenService(config);
    const t1 = service.signAccessToken({ userId: 'user-1', accountType: 'standard' });
    const t2 = service.signAccessToken({ userId: 'user-1', accountType: 'standard' });

    expect(t1).not.toBe(t2);
    const verified = service.verifyAccessToken(t1);
    expect(verified.sub).toBe('user-1');
    expect(verified.accountType).toBe('standard');
    expect(verified.iss).toBe(config.issuer);
    expect(verified.aud).toBe(config.audience);
  });

  it('rejects expired tokens, wrong secret, wrong issuer/audience, and unexpected algorithm', () => {
    const service = new TokenService(config);

    const expired = jwt.sign({ accountType: 'standard' }, config.secret, {
      algorithm: 'HS256',
      issuer: config.issuer,
      audience: config.audience,
      subject: 'user-1',
      jwtid: 'jti-1',
      expiresIn: -10,
    });
    expect(() => service.verifyAccessToken(expired)).toThrow(/expired/i);

    const wrongAlgo = jwt.sign({ accountType: 'standard' }, config.secret, {
      algorithm: 'HS512',
      issuer: config.issuer,
      audience: config.audience,
      subject: 'user-1',
      jwtid: 'jti-2',
      expiresIn: '1h',
    });
    expect(() => service.verifyAccessToken(wrongAlgo)).toThrow(AppError);

    const wrongIssuer = jwt.sign({ accountType: 'standard' }, config.secret, {
      algorithm: 'HS256',
      issuer: 'wrong-issuer',
      audience: config.audience,
      subject: 'user-1',
      jwtid: 'jti-3',
      expiresIn: '1h',
    });
    expect(() => service.verifyAccessToken(wrongIssuer)).toThrow(AppError);

    const otherSecretService = new TokenService({
      ...config,
      secret: 'different-secret-that-is-also-over-32-characters',
    });
    const token = otherSecretService.signAccessToken({ userId: 'user-1', accountType: 'eval' });
    expect(() => service.verifyAccessToken(token)).toThrow(AppError);
  });
});
