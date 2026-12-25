import {
  ALLERGEN_ALIASES,
  CANONICAL_ALLERGENS,
  CITY_ALIASES,
  CITY_CENTER_COORDINATES,
  MAX_MONETARY_AMOUNT,
  SUPPORTED_CITIES,
  USER_DIET_ALIASES,
  USER_DIETS,
  type CanonicalAllergen,
  type DishVegType,
  type SupportedCity,
  type UserDiet,
} from '../constants/domain.js';
import { AppError } from '../errors/app-error.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function collapseWhitespace(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function tryNormalizeCity(input: string): SupportedCity | null {
  const key = collapseWhitespace(input);
  return CITY_ALIASES[key] ?? null;
}

export function normalizeCity(input: string): SupportedCity {
  const normalized = tryNormalizeCity(input);
  if (!normalized) {
    throw AppError.badRequest(
      `Unsupported city "${input}". Supported cities: ${SUPPORTED_CITIES.join(', ')}.`,
      { field: 'city', value: input, supportedValues: SUPPORTED_CITIES },
      'INVALID_CITY',
    );
  }
  return normalized;
}

export function getCityCenterCoordinates(city: SupportedCity): { lat: number; lng: number } {
  const coords = CITY_CENTER_COORDINATES[city];
  return { lat: coords.lat, lng: coords.lng };
}

export function tryNormalizeUserDiet(input: string): UserDiet | null {
  const key = collapseWhitespace(input);
  return USER_DIET_ALIASES[key] ?? null;
}

export function normalizeUserDiet(input: string): UserDiet {
  const normalized = tryNormalizeUserDiet(input);
  if (!normalized) {
    throw AppError.badRequest(
      `Unsupported diet "${input}". Supported diets: ${USER_DIETS.join(', ')}.`,
      { field: 'diet', value: input, supportedValues: USER_DIETS },
      'INVALID_DIET',
    );
  }
  return normalized;
}

export function tryNormalizeAllergen(input: string): CanonicalAllergen | null {
  const key = collapseWhitespace(input).replace(/[\s-]+/g, '_');
  return ALLERGEN_ALIASES[key] ?? null;
}

export function normalizeAllergen(input: string): CanonicalAllergen {
  const normalized = tryNormalizeAllergen(input);
  if (!normalized) {
    throw AppError.badRequest(
      `Unsupported allergen "${input}". Supported allergens: ${CANONICAL_ALLERGENS.join(', ')}.`,
      { field: 'allergens', value: input, supportedValues: CANONICAL_ALLERGENS },
      'INVALID_ALLERGEN',
    );
  }
  return normalized;
}

export function normalizeAllergens(inputs: readonly string[]): CanonicalAllergen[] {
  const seen = new Set<CanonicalAllergen>();
  const unknown: string[] = [];

  for (const raw of inputs) {
    const normalized = tryNormalizeAllergen(raw);
    if (!normalized) {
      unknown.push(raw);
      continue;
    }
    seen.add(normalized);
  }

  if (unknown.length > 0) {
    throw AppError.badRequest(
      `Unsupported allergen(s): ${unknown.join(', ')}. Supported allergens: ${CANONICAL_ALLERGENS.join(', ')}.`,
      { field: 'allergens', unknownValues: unknown, supportedValues: CANONICAL_ALLERGENS },
      'INVALID_ALLERGEN',
    );
  }

  return Array.from(seen);
}

export interface DishDietAttributes {
  vegType: DishVegType;
  jainFriendly: boolean;
}

/**
 * Pure diet compatibility check shared across commerce API and future MCP tools.
 * Allergen restrictions are independent and must be checked separately.
 */
export function isDishCompatibleWithDiet(userDiet: UserDiet, dish: DishDietAttributes): boolean {
  switch (userDiet) {
    case 'veg':
      return dish.vegType === 'veg';
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly === true;
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'nonveg':
      return true;
  }
}

/**
 * Returns true only if both user and dish allergen lists contain exclusively valid
 * canonical allergens (or recognized aliases) and have no overlap.
 *
 * Fails closed:
 * - Throws AppError if an unsupported user allergen is supplied.
 * - Returns false if any dish allergen is unknown, invalid, or matches a user restriction.
 */
export function isDishSafeForAllergens(
  userAllergens: readonly string[],
  dishAllergens: readonly string[],
): boolean {
  const restricted = new Set(normalizeAllergens(userAllergens));

  for (const dishAllergen of dishAllergens) {
    const normalized = tryNormalizeAllergen(dishAllergen);
    if (!normalized) {
      // Fail closed whenever catalogue data contains an unknown or invalid allergen.
      return false;
    }
    if (restricted.has(normalized)) {
      return false;
    }
  }

  return true;
}

export function isValidMonetaryAmount(value: number): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false;
  }
  if (value < 0 || value > MAX_MONETARY_AMOUNT) {
    return false;
  }
  // Reject values with more than 2 decimal places without floating-point drift
  const text = value.toString();
  if (text.includes('e') || text.includes('E')) {
    return false;
  }
  const decimalPart = text.split('.')[1];
  return decimalPart === undefined || decimalPart.length <= 2;
}

export function toMoneyString(value: number): string {
  if (!isValidMonetaryAmount(value)) {
    throw AppError.badRequest(
      `Invalid monetary amount "${value}". Must be a non-negative number with at most 2 decimal places.`,
      { field: 'amount', value },
      'INVALID_AMOUNT',
    );
  }
  return value.toFixed(2);
}

export function isValidLatitude(lat: number): boolean {
  return typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90;
}

export function isValidLongitude(lng: number): boolean {
  return typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

export function areValidCoordinates(lat: number, lng: number): boolean {
  return isValidLatitude(lat) && isValidLongitude(lng);
}

export function getPasswordByteLength(password: string): number {
  return Buffer.byteLength(password, 'utf8');
}
