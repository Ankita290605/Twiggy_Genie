import { z } from 'zod';
import {
  allergensSchema,
  citySchema,
  deliveryAddressSchema,
  latitudeSchema,
  longitudeSchema,
  moneySchema,
  userDietSchema,
} from '../../shared/validators/domain.validators.js';

export const updateProfileSchema = z
  .object({
    deliveryAddress: deliveryAddressSchema.nullable().optional(),
    city: citySchema.nullable().optional(),
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
    diet: userDietSchema.optional(),
    allergens: allergensSchema.optional(),
    defaultBudget: moneySchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined;
    const hasLng = data.longitude !== undefined;

    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasLat ? 'longitude' : 'latitude'],
        message: 'latitude and longitude must be provided together.',
      });
    } else if (hasLat && hasLng) {
      const latNull = data.latitude === null;
      const lngNull = data.longitude === null;
      if (latNull !== lngNull) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['latitude'],
          message: 'latitude and longitude must both be numbers or both be null.',
        });
      }
    }

    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one profile field must be provided for update.',
      });
    }
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
