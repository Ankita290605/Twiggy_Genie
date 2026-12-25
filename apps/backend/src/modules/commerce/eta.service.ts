import { Prisma, type Restaurant, type UserProfile } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { getCityCenterCoordinates, isValidLatitude, isValidLongitude } from '../../shared/utils/domain.js';
import type { SupportedCity } from '../../shared/constants/domain.js';

export interface EtaResult {
  distanceKm: number;
  preparationMinutes: number;
  travelMinutes: number;
  estimatedDeliveryMinutes: number;
}

export class EtaService {
  constructor(readonly speedKmh = 20) {
    if (!Number.isFinite(speedKmh) || speedKmh <= 0 || speedKmh > 200) {
      throw new Error('Delivery speed must be between 0 and 200 km/h.');
    }
  }

  coordinates(profile: Pick<UserProfile, 'latitude' | 'longitude' | 'city'>): { lat: number; lng: number } {
    if (profile.latitude !== null && profile.longitude !== null) {
      const lat = Number(profile.latitude);
      const lng = Number(profile.longitude);
      if (!isValidLatitude(lat) || !isValidLongitude(lng)) throw AppError.badRequest('Invalid profile coordinates.', undefined, 'INVALID_COORDINATES');
      return { lat, lng };
    }
    if (profile.city) return getCityCenterCoordinates(profile.city as SupportedCity);
    throw AppError.badRequest('Set a city or delivery coordinates first.', undefined, 'LOCATION_REQUIRED');
  }

  calculate(profile: Pick<UserProfile, 'latitude' | 'longitude' | 'city'>, restaurant: Pick<Restaurant, 'lat' | 'lng'>, preparationMinutes: number): EtaResult {
    const from = this.coordinates(profile);
    const to = { lat: Number(restaurant.lat), lng: Number(restaurant.lng) };
    if (!isValidLatitude(to.lat) || !isValidLongitude(to.lng) || !Number.isInteger(preparationMinutes) || preparationMinutes < 0) {
      throw AppError.badRequest('Invalid ETA inputs.', undefined, 'INVALID_ETA_INPUT');
    }
    const radians = (degrees: number) => degrees * Math.PI / 180;
    const dLat = radians(to.lat - from.lat);
    const dLng = radians(to.lng - from.lng);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / 2) ** 2;
    const distanceKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const travelMinutes = Math.ceil(distanceKm / this.speedKmh * 60);
    return { distanceKm: Number(distanceKm.toFixed(2)), preparationMinutes, travelMinutes, estimatedDeliveryMinutes: preparationMinutes + travelMinutes };
  }
}

export function money(value: Prisma.Decimal): string { return value.toFixed(2); }
export function amount(value: Prisma.Decimal | number | string): Prisma.Decimal { return new Prisma.Decimal(value); }
