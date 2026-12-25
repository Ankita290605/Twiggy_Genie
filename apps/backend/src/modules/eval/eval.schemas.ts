import { z } from 'zod';
import {
  allergensSchema,
  citySchema,
  moneySchema,
  userDietSchema,
} from '../../shared/validators/domain.validators.js';

export const evalTokenRequestSchema = z
  .object({
    diet: userDietSchema,
    allergens: allergensSchema.default([]),
    city: citySchema,
    budget: moneySchema,
  })
  .strict();

export type EvalTokenRequestInput = z.infer<typeof evalTokenRequestSchema>;
