import { z } from 'zod';
import { allergensSchema, moneySchema, userDietSchema } from '../../shared/validators/domain.validators.js';
import { destinationOverrideSchema } from '../commerce/destination.js';

export const conversationIdSchema = z.string().uuid();
export const createConversationSchema = z.object({ title: z.string().trim().min(1).max(120).optional() }).strict();
export const listConversationsSchema = z.object({ page: z.coerce.number().int().min(1).max(100).default(1), limit: z.coerce.number().int().min(1).max(20).default(20) }).strict();
export const chatSchema = z.object({ message: z.string().trim().min(1).max(2000) }).strict();
export const genieActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), dishId: z.string().regex(/^D\d{4,}$/), quantity: z.number().int().min(1).max(99).default(1), replaceCart: z.boolean().default(false) }).strict(),
  z.object({ type: z.literal('set_quantity'), dishId: z.string().regex(/^D\d{4,}$/), quantity: z.number().int().min(0).max(99) }).strict(),
  z.object({ type: z.literal('remove'), dishId: z.string().regex(/^D\d{4,}$/) }).strict(),
  z.object({ type: z.literal('clear') }).strict(),
  z.object({ type: z.literal('preview') }).strict(),
  z.object({ type: z.literal('cancel_checkout') }).strict(),
]);
export type GenieAction = z.infer<typeof genieActionSchema>;

export const activeConstraintsSchema = z.object({
  diet: userDietSchema.nullable(),
  allergens: allergensSchema,
  maxBudget: moneySchema.nullable(),
  maxEtaMinutes: z.number().int().min(1).max(600).nullable(),
  cuisine: z.string().min(1).max(100).nullable(),
  spiceLevel: z.number().int().min(0).max(5).nullable(),
  minSpiceLevel: z.number().int().min(0).max(5).nullable().default(null),
  cuisineCleared: z.boolean().default(false),
  spiceCleared: z.boolean().default(false),
  etaCleared: z.boolean().default(false),
}).strict();

const encryptedChallengeSchema = z.object({ iv: z.string(), tag: z.string(), data: z.string() }).strict();
export const pendingCheckoutSchema = z.object({
  state: z.enum(['AWAITING_CONFIRMATION', 'AWAITING_EXTRA_CONFIRMATION', 'PLACING']),
  confirmationId: z.string().uuid(),
  expiresAt: z.string().datetime(),
  cartVersion: z.number().int().min(0),
  totalAmount: z.string().regex(/^\d+\.\d{2}$/),
  encryptedChallenge: encryptedChallengeSchema.nullable(),
  deliveryAddress: z.string().nullable().optional(),
  items: z.array(z.object({ dishId: z.string().regex(/^D\d{4,}$/), quantity: z.number().int().min(1).max(99) }).strict()).optional(),
}).strict();
export const pendingPreferenceSchema = z.object({
  input: z.object({
    preferredSpiceLevel: z.number().int().min(0).max(5).nullable().optional(),
    preferredCuisines: z.array(z.string()).optional(),
    dislikedIngredients: z.array(z.string()).optional(),
    defaultBudget: moneySchema.nullable().optional(),
  }).strict(),
  expiresAt: z.string().datetime(),
}).strict();

export const pendingCartEditSchema = z.object({
  kind: z.enum(['update', 'remove']),
  dishId: z.string().regex(/^D\d{4,}$/),
  quantity: z.number().int().min(0).max(99),
  cartVersion: z.number().int().min(0),
  expiresAt: z.string().datetime(),
}).strict();

export const conversationContextSchema = z.object({
  constraints: activeConstraintsSchema,
  pending: pendingCheckoutSchema.nullable(),
  pendingCartEdit: pendingCartEditSchema.nullable().default(null),
  pendingPreference: pendingPreferenceSchema.nullable().default(null),
  pendingSpice: z.object({ expiresAt: z.string().datetime() }).strict().nullable().default(null),
  destination: destinationOverrideSchema.nullable().default(null),
  lastRestaurantId: z.string().regex(/^R\d{3,}$/).nullable(),
  lastDishId: z.string().regex(/^D\d{4,}$/).nullable(),
  lastOrderId: z.string().uuid().nullable(),
  recentDishes: z.array(z.object({ id: z.string().regex(/^D\d{4,}$/), name: z.string().min(1).max(120), restaurantId: z.string().regex(/^R\d{3,}$/), restaurantName: z.string().min(1).max(120) }).strict()).max(24).default([]),
  presentedDishIds: z.array(z.string().regex(/^D\d{4,}$/)).max(12).default([]),
  presentedOrderReliable: z.boolean().default(false),
}).strict();

export type ActiveConstraints = z.infer<typeof activeConstraintsSchema>;
export type PendingCheckout = z.infer<typeof pendingCheckoutSchema>;
export type ConversationContext = z.infer<typeof conversationContextSchema>;
export type ChatInput = z.infer<typeof chatSchema>;

export function initialConversationContext(): ConversationContext {
  return { constraints: { diet: null, allergens: [], maxBudget: null, maxEtaMinutes: null, cuisine: null, spiceLevel: null, minSpiceLevel: null, cuisineCleared: false, spiceCleared: false, etaCleared: false }, pending: null, pendingCartEdit: null, pendingPreference: null, pendingSpice: null, destination: null, lastRestaurantId: null, lastDishId: null, lastOrderId: null, recentDishes: [], presentedDishIds: [], presentedOrderReliable: false };
}
