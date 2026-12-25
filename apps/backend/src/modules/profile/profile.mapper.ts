import type { UserProfile } from '@prisma/client';
import type { LocationSource, UserDiet } from '../../shared/constants/domain.js';

export interface SafeUserProfile {
  userId: string;
  deliveryAddress: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  locationSource: LocationSource | null;
  diet: UserDiet;
  allergens: string[];
  defaultBudget: number | null;
  createdAt: string;
  updatedAt: string;
}

function decimalToNumber(value: { toString(): string } | null): number | null {
  if (value === null) {
    return null;
  }
  return Number(value.toString());
}

export function toSafeProfile(profile: UserProfile): SafeUserProfile {
  return {
    userId: profile.userId,
    deliveryAddress: profile.deliveryAddress,
    city: profile.city,
    latitude: decimalToNumber(profile.latitude),
    longitude: decimalToNumber(profile.longitude),
    locationSource: profile.locationSource,
    diet: profile.diet,
    allergens: [...profile.allergens],
    defaultBudget: decimalToNumber(profile.defaultBudget),
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}
