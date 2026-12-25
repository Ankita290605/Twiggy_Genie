import { z } from 'zod';

export const cartDishIdSchema = z.string().regex(/^D\d{4,}$/);
export const addCartItemSchema = z.object({ dishId: cartDishIdSchema, quantity: z.number().int().min(1).max(99).default(1), replaceCart: z.boolean().default(false) }).strict();
export const updateCartItemSchema = z.object({ quantity: z.number().int().min(0).max(99) }).strict();
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
