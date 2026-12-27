import { z } from 'zod';
import type { UserProfile } from '@prisma/client';
import { CITY_ALIASES } from '../../shared/constants/domain.js';
import { citySchema, deliveryAddressSchema } from '../../shared/validators/domain.validators.js';

/** A conversational destination never contains invented street coordinates. */
export const destinationOverrideSchema = z.object({
  city: citySchema,
  deliveryAddress: deliveryAddressSchema,
}).strict().superRefine((value, ctx) => {
  const aliases = Object.entries(CITY_ALIASES).filter(([, city]) => city === value.city);
  const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = aliases.some(([alias]) => new RegExp(`(^|[^a-z])${escaped(alias)}(?=$|[^a-z])`, 'i').test(value.deliveryAddress));
  const streetWords = value.deliveryAddress.replace(new RegExp(aliases.map(([alias]) => escaped(alias)).join('|'), 'ig'), '').match(/[a-z0-9]+/gi) ?? [];
  if (!named || streetWords.length < 2 || streetWords.join('').length < 5) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deliveryAddress'], message: 'Include a detailed address and its supported city.' });
});

export type DestinationOverride = z.infer<typeof destinationOverrideSchema>;

export function profileAtDestination(profile: UserProfile, destination?: DestinationOverride): UserProfile {
  return destination ? { ...profile, city: destination.city, deliveryAddress: destination.deliveryAddress, latitude: null, longitude: null } : profile;
}
