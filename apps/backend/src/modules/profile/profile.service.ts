import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { getCityCenterCoordinates, toMoneyString } from '../../shared/utils/domain.js';
import { toSafeProfile, type SafeUserProfile } from './profile.mapper.js';
import type { UpdatePreferencesInput, UpdateProfileInput } from './profile.schemas.js';

export class ProfileService {
  constructor(private readonly prisma: PrismaClient) {}

  async getProfileByUserId(userId: string): Promise<SafeUserProfile> {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });

    if (!profile) {
      throw AppError.notFound('User profile not found.', 'PROFILE_NOT_FOUND');
    }

    return toSafeProfile(profile);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<SafeUserProfile> {
    const data: Prisma.UserProfileUpdateInput = {};
    const hasExplicitCoords = input.latitude !== undefined && input.longitude !== undefined;

    if (input.deliveryAddress !== undefined) {
      data.deliveryAddress = input.deliveryAddress;
    }

    if (input.city !== undefined) {
      data.city = input.city;

      if (!hasExplicitCoords) {
        const existing = await this.prisma.userProfile.findUnique({
          where: { userId },
          select: {
            city: true,
            latitude: true,
            longitude: true,
            locationSource: true,
          },
        });

        if (!existing) {
          throw AppError.notFound('User profile not found.', 'PROFILE_NOT_FOUND');
        }

        if (input.city === null) {
          data.latitude = null;
          data.longitude = null;
          data.locationSource = null;
        } else if (existing.city !== input.city) {
          if (existing.locationSource === 'city_default') {
            const coords = getCityCenterCoordinates(input.city);
            data.latitude = new Prisma.Decimal(coords.lat.toFixed(6));
            data.longitude = new Prisma.Decimal(coords.lng.toFixed(6));
            data.locationSource = 'city_default';
          } else if (existing.latitude !== null || existing.longitude !== null) {
            // Invalidate stale user-provided coordinates when city changes without new coordinates.
            data.latitude = null;
            data.longitude = null;
            data.locationSource = null;
          }
        }
      }
    }

    if (input.latitude !== undefined && input.longitude !== undefined) {
      if (input.latitude === null && input.longitude === null) {
        data.latitude = null;
        data.longitude = null;
        data.locationSource = null;
      } else if (input.latitude !== null && input.longitude !== null) {
        data.latitude = new Prisma.Decimal(input.latitude.toFixed(6));
        data.longitude = new Prisma.Decimal(input.longitude.toFixed(6));
        data.locationSource = 'user';
      }
    }

    if (input.diet !== undefined) {
      data.diet = input.diet;
    }

    if (input.allergens !== undefined) {
      data.allergens = input.allergens;
    }

    if (input.defaultBudget !== undefined) {
      data.defaultBudget =
        input.defaultBudget === null ? null : new Prisma.Decimal(toMoneyString(input.defaultBudget));
    }

    if (input.preferredSpiceLevel !== undefined) data.preferredSpiceLevel = input.preferredSpiceLevel;
    if (input.preferredCuisines !== undefined) data.preferredCuisines = input.preferredCuisines;
    if (input.dislikedIngredients !== undefined) data.dislikedIngredients = input.dislikedIngredients;

    try {
      const updated = await this.prisma.userProfile.update({
        where: { userId },
        data,
      });
      return toSafeProfile(updated);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        throw AppError.notFound('User profile not found.', 'PROFILE_NOT_FOUND');
      }
      throw err;
    }
  }

  async getPreferences(userId: string) {
    const profile = await this.getProfileByUserId(userId);
    return { diet: profile.diet, allergens: profile.allergens, defaultBudget: profile.defaultBudget, preferredSpiceLevel: profile.preferredSpiceLevel, preferredCuisines: profile.preferredCuisines, dislikedIngredients: profile.dislikedIngredients };
  }

  async updatePreferences(userId: string, input: UpdatePreferencesInput) {
    await this.updateProfile(userId, input);
    return this.getPreferences(userId);
  }
}
