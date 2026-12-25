import { z } from 'zod';
import { allergensSchema, citySchema, moneySchema, userDietSchema } from '../../shared/validators/domain.validators.js';

const queryNumber = z.coerce.number().finite();
const optionalBool = z.enum(['true', 'false']).transform((value) => value === 'true').optional();
export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const allergenQuery = z.string().transform((value) => value.split(',').map((part) => part.trim())).pipe(allergensSchema).optional();
export const menuFilterSchema = pageSchema.extend({
  diet: userDietSchema.optional(),
  allergens: allergenQuery,
  maxPrice: queryNumber.pipe(moneySchema).optional(),
  budget: queryNumber.pipe(moneySchema).optional(),
  spiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  minRating: queryNumber.min(0).max(5).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  maxEtaMinutes: z.coerce.number().int().min(1).max(600).optional(),
}).strict();
export const restaurantSearchSchema = menuFilterSchema.extend({
  city: citySchema.optional(),
  cuisine: z.string().trim().min(1).max(100).optional(),
  open: optionalBool,
  includeClosed: optionalBool,
});
export const restaurantIdSchema = z.string().regex(/^R\d{3,}$/);
export type MenuFilters = z.infer<typeof menuFilterSchema>;
export type RestaurantFilters = z.infer<typeof restaurantSearchSchema>;
