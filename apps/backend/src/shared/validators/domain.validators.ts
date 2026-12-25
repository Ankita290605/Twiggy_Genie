import { z } from 'zod';
import {
  CANONICAL_ALLERGENS,
  MAX_MONETARY_AMOUNT,
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  SUPPORTED_CITIES,
  USER_DIETS,
  type CanonicalAllergen,
} from '../constants/domain.js';
import {
  getPasswordByteLength,
  isValidLatitude,
  isValidLongitude,
  isValidMonetaryAmount,
  normalizeEmail,
  tryNormalizeAllergen,
  tryNormalizeCity,
  tryNormalizeUserDiet,
} from '../utils/domain.js';

export const emailSchema = z
  .string({ required_error: 'Email is required' })
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .email('Must be a valid email address')
  .transform(normalizeEmail);

export const passwordSchema = z
  .string({ required_error: 'Password is required' })
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
  .refine(
    (value) => value.trim().length > 0,
    'Password cannot consist only of whitespace',
  )
  .refine(
    (value) => getPasswordByteLength(value) <= MAX_PASSWORD_BYTES,
    `Password must not exceed ${MAX_PASSWORD_BYTES} bytes (bcrypt limit)`,
  );

export const loginPasswordSchema = z
  .string({ required_error: 'Password is required' })
  .min(1, 'Password is required')
  .refine(
    (value) => getPasswordByteLength(value) <= MAX_PASSWORD_BYTES,
    `Password must not exceed ${MAX_PASSWORD_BYTES} bytes`,
  );

export const nameSchema = z
  .string({ required_error: 'Name is required' })
  .trim()
  .min(1, 'Name is required')
  .max(120, 'Name must be at most 120 characters');

export const citySchema = z
  .string({ required_error: 'City is required' })
  .trim()
  .min(1, 'City is required')
  .transform((raw, ctx) => {
    const normalized = tryNormalizeCity(raw);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported city "${raw}". Supported cities: ${SUPPORTED_CITIES.join(', ')}.`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const userDietSchema = z
  .string({ required_error: 'Diet is required' })
  .trim()
  .min(1, 'Diet is required')
  .transform((raw, ctx) => {
    const normalized = tryNormalizeUserDiet(raw);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported diet "${raw}". Supported diets: ${USER_DIETS.join(', ')}.`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const allergensSchema = z
  .array(z.string().trim().min(1, 'Allergen value cannot be empty'))
  .max(30, 'Too many allergen entries')
  .transform((items, ctx) => {
    const seen = new Set<CanonicalAllergen>();
    const unknown: string[] = [];

    for (const item of items) {
      const normalized = tryNormalizeAllergen(item);
      if (!normalized) {
        unknown.push(item);
        continue;
      }
      seen.add(normalized);
    }

    if (unknown.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported allergen(s): ${unknown.join(', ')}. Supported allergens: ${CANONICAL_ALLERGENS.join(', ')}.`,
      });
      return z.NEVER;
    }

    return Array.from(seen);
  });

export const moneySchema = z
  .number({
    required_error: 'Amount is required',
    invalid_type_error: 'Amount must be a number',
  })
  .finite('Amount must be a finite number')
  .min(0, 'Amount must be non-negative')
  .max(MAX_MONETARY_AMOUNT, `Amount must not exceed ${MAX_MONETARY_AMOUNT}`)
  .refine(
    isValidMonetaryAmount,
    'Amount must be a valid non-negative number with at most 2 decimal places',
  );

export const latitudeSchema = z
  .number({ invalid_type_error: 'Latitude must be a number' })
  .finite('Latitude must be finite')
  .refine(isValidLatitude, 'Latitude must be between -90 and 90');

export const longitudeSchema = z
  .number({ invalid_type_error: 'Longitude must be a number' })
  .finite('Longitude must be finite')
  .refine(isValidLongitude, 'Longitude must be between -180 and 180');

export const deliveryAddressSchema = z
  .string()
  .trim()
  .min(5, 'Delivery address must be at least 5 characters')
  .max(500, 'Delivery address must be at most 500 characters');
