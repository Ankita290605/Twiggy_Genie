import type { Dish, Prisma, PrismaClient, UserProfile } from '@prisma/client';
import type { UserDiet } from '../../shared/constants/domain.js';
import { isDishCompatibleWithDiet, isDishSafeForAllergens, normalizeAllergens } from '../../shared/utils/domain.js';
import { AppError } from '../../shared/errors/app-error.js';

export interface DishLimits {
  diet?: UserDiet;
  allergens?: string[];
  maxPrice?: number;
  spiceLevel?: number;
  minRating?: number;
  search?: string;
}

export function dishIssues(dish: Dish, profile: UserProfile, limits: DishLimits = {}): string[] {
  const issues: string[] = [];
  if (!isDishCompatibleWithDiet(profile.diet, dish) || (limits.diet && !isDishCompatibleWithDiet(limits.diet, dish))) issues.push('DIET_INCOMPATIBLE');
  const allergens = normalizeAllergens([...(profile.allergens ?? []), ...(limits.allergens ?? [])]);
  if (!Array.isArray(dish.allergens) || !isDishSafeForAllergens(allergens, dish.allergens)) issues.push('ALLERGEN_CONFLICT');
  if (limits.maxPrice !== undefined && dish.price.gt(limits.maxPrice)) issues.push('PRICE_EXCEEDED');
  if (limits.spiceLevel !== undefined && dish.spiceLevel !== limits.spiceLevel) issues.push('SPICE_MISMATCH');
  if (limits.minRating !== undefined && dish.rating.lt(limits.minRating)) issues.push('RATING_BELOW_MINIMUM');
  if (limits.search && !dish.name.toLowerCase().includes(limits.search.toLowerCase())) issues.push('SEARCH_MISMATCH');
  return issues;
}

export function assertDishSafe(dish: Dish, profile: UserProfile): void {
  const issue = dishIssues(dish, profile)[0];
  if (issue) throw AppError.conflict('Dish conflicts with the current profile.', issue);
}

export async function getCommerceProfile(db: PrismaClient | Prisma.TransactionClient, userId: string): Promise<UserProfile> {
  const profile = await db.userProfile.findUnique({ where: { userId } });
  if (!profile) throw AppError.notFound('Profile not found.', 'PROFILE_NOT_FOUND');
  if (!Array.isArray(profile.allergens)) throw AppError.conflict('Profile allergens are invalid.', 'PROFILE_ALLERGENS_INVALID');
  return profile;
}
