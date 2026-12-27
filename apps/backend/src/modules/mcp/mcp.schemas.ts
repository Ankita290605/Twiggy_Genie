import { z } from 'zod';
import { allergensSchema, citySchema, moneySchema, userDietSchema } from '../../shared/validators/domain.validators.js';
import { addCartItemSchema, cartDishIdSchema, updateCartItemSchema } from '../cart/cart.schemas.js';
import { cancelOrderSchema, orderIdSchema, placeOrderSchema, previewSchema } from '../orders/orders.schemas.js';
import { restaurantIdSchema } from '../restaurants/restaurants.schemas.js';
import { updatePreferencesSchema } from '../profile/profile.schemas.js';
import { destinationOverrideSchema } from '../commerce/destination.js';

const page = z.number().int().min(1).max(100).default(1);
const limit = z.number().int().min(1).max(50).default(20);
const filters = {
  diet: userDietSchema.optional(),
  allergens: allergensSchema.optional(),
  maxPrice: moneySchema.optional(),
  budget: moneySchema.optional(),
  spiceLevel: z.number().int().min(0).max(5).optional(),
  minRating: z.number().finite().min(0).max(5).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  maxEtaMinutes: z.number().int().min(1).max(600).optional(),
  destination: destinationOverrideSchema.optional(),
  page,
  limit,
};
export const searchInput = z.object({ ...filters, city: citySchema.optional(), cuisine: z.string().trim().min(1).max(100).optional(), open: z.boolean().optional(), includeClosed: z.boolean().optional() }).strict();
export const menuInput = z.object({ restaurantId: restaurantIdSchema.optional(), dishId: cartDishIdSchema.optional(), ...filters }).strict();
export const addInput = addCartItemSchema.extend({ destination: destinationOverrideSchema.optional() });
export const viewInput = z.object({ destination: destinationOverrideSchema.optional() }).strict();
export const updateInput = updateCartItemSchema.extend({ dishId: cartDishIdSchema, destination: destinationOverrideSchema.optional() }).strict();
export const removeInput = z.object({ dishId: cartDishIdSchema, destination: destinationOverrideSchema.optional() }).strict();
export const previewInput = previewSchema;
export const placeInput = placeOrderSchema;
export const trackInput = z.object({ orderId: orderIdSchema.optional(), confirmationId: z.string().uuid().optional() }).strict();
export const cancelInput = cancelOrderSchema.extend({ orderId: orderIdSchema }).strict();

const money = z.string().regex(/^\d+\.\d{2}$/);
const eta = z.object({ distanceKm: z.number(), preparationMinutes: z.number().int(), travelMinutes: z.number().int(), estimatedDeliveryMinutes: z.number().int() });
const restaurant = z.object({ id: restaurantIdSchema, name: z.string(), city: z.string(), cuisine: z.string(), rating: z.number(), isOpen: z.boolean(), orderable: z.boolean(), priceBand: z.number().int(), openHours: z.string() });
const dish = z.object({ id: cartDishIdSchema, restaurantId: restaurantIdSchema, name: z.string(), vegType: z.string(), jainFriendly: z.boolean(), spiceLevel: z.number().int(), allergens: z.array(z.string()), price: money, rating: z.number(), prepMinutes: z.number().int(), available: z.boolean(), eta });
const pagination = { page: z.number().int(), limit: z.number().int(), hasMore: z.boolean() };
const cartItem = z.object({ id: z.string(), dishId: cartDishIdSchema, name: z.string(), quantity: z.number().int(), unitPrice: money, subtotal: money, issues: z.array(z.string()) });
const cartRestaurant = z.object({ id: restaurantIdSchema, name: z.string(), city: z.string(), isOpen: z.boolean() });
export const cartOutput = z.object({ id: z.string().nullable(), version: z.number().int(), restaurant: cartRestaurant.nullable(), items: z.array(cartItem), totalAmount: money, eta: eta.nullable(), issues: z.array(z.string()), defaultBudget: money.nullable(), deliveryAddress: z.string().optional(), destinationApproximate: z.boolean().optional() });
export const searchOutput = z.object({ items: z.array(z.object({ restaurant, matchingDishes: z.array(dish) })), ...pagination, defaultBudget: money.nullable() });
export const menuOutput = z.object({ restaurant, items: z.array(dish), ...pagination, defaultBudget: money.nullable() });
export const detailOutput = restaurant;
export const previewOutput = z.object({ confirmationId: z.string().uuid(), expiresAt: z.string(), cartVersion: z.number().int(), restaurant: cartRestaurant, items: z.array(cartItem), totalAmount: money, deliveryAddress: z.string().optional(), destinationApproximate: z.boolean().optional(), estimatedDeliveryMinutes: z.number().int(), estimatedDeliveryAt: z.string(), requiresExtraConfirmation: z.boolean(), defaultBudget: money.nullable() });
const orderItem = z.object({ id: z.string(), dishId: cartDishIdSchema, name: z.string(), quantity: z.number().int(), unitPrice: money, subtotal: money });
const history = z.object({ previousStatus: z.string().nullable(), newStatus: z.string(), createdAt: z.string() });
export const orderOutput = z.object({ id: z.string().uuid(), restaurantId: restaurantIdSchema, status: z.string(), totalAmount: money, deliveryAddress: z.string(), estimatedDeliveryAt: z.string(), nextStatusAt: z.string().nullable(), cancellationReason: z.string().nullable(), cancelledAt: z.string().nullable(), createdAt: z.string(), items: z.array(orderItem), history: z.array(history) });
export const placedOutput = z.object({ order: orderOutput });
export const preferencesInput = updatePreferencesSchema;
export const preferencesOutput = z.object({ diet: userDietSchema, allergens: allergensSchema, defaultBudget: moneySchema.nullable(), preferredSpiceLevel: z.number().int().min(0).max(5).nullable(), preferredCuisines: z.array(z.string()), dislikedIngredients: z.array(z.string()) });
