import { z } from 'zod';
import { moneySchema } from '../../shared/validators/domain.validators.js';
import { destinationOverrideSchema } from '../commerce/destination.js';

export const previewSchema = z.object({
  maxTotal: moneySchema.optional(),
  maxEtaMinutes: z.number().int().min(1).max(600).optional(),
  destination: destinationOverrideSchema.optional(),
}).strict();
export const placeOrderSchema = z.object({
  confirmationId: z.string().uuid(),
  approval: z.literal('PLACE_ORDER'),
  extraApproval: z.literal('CONFIRM_HIGH_VALUE').optional(),
  extraApprovalToken: z.string().min(20).max(200).optional(),
}).strict();
export const cancelOrderSchema = z.object({ reason: z.string().trim().min(1).max(500).optional() }).strict();
export const orderIdSchema = z.string().uuid();
export const listOrdersSchema = z.object({ page: z.coerce.number().int().min(1).max(100).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }).strict();
export type PreviewInput = z.infer<typeof previewSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
