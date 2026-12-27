import { Prisma, type Dish, type Restaurant, type UserProfile } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { EtaService } from '../../src/modules/commerce/eta.service.js';
import { profileAtDestination } from '../../src/modules/commerce/destination.js';
import { dishIssues } from '../../src/modules/commerce/safety.js';
import { MenuService } from '../../src/modules/restaurants/restaurants.service.js';
import { CartService } from '../../src/modules/cart/cart.service.js';
import { nextTransition } from '../../src/modules/orders/order-simulator.js';
import { addCartItemSchema, updateCartItemSchema } from '../../src/modules/cart/cart.schemas.js';

const restaurant = { id: 'R001', city: 'Bengaluru', lat: new Prisma.Decimal('12.971600'), lng: new Prisma.Decimal('77.594600'), isOpen: true } as Restaurant;
const profile = { city: 'Bengaluru', latitude: null, longitude: null, diet: 'veg', allergens: ['peanut'], defaultBudget: new Prisma.Decimal('300.00') } as UserProfile;
function dish(overrides: Partial<Dish> = {}): Dish {
  return { id: 'D0001', restaurantId: 'R001', name: 'Safe dish', vegType: 'veg', jainFriendly: true, spiceLevel: 0, allergens: [], price: new Prisma.Decimal('125.50'), prepMinutes: 12, rating: new Prisma.Decimal('4.5'), ...overrides } as Dish;
}
const filters = { page: 1, limit: 20 };

describe('commerce safety and ETA', () => {
  it('uses city-center fallback and a straight-line ETA', () => {
    const eta = new EtaService(20).calculate(profile, restaurant, 12);
    expect(eta).toEqual({ distanceKm: 0, preparationMinutes: 12, travelMinutes: 0, estimatedDeliveryMinutes: 12 });
    const farther = new EtaService(20).calculate(profile, { lat: new Prisma.Decimal('13.071600'), lng: restaurant.lng }, 12);
    expect(farther.distanceKm).toBeGreaterThan(11);
    expect(farther.travelMinutes).toBeGreaterThan(30);
  });
  it('uses saved coordinates until a validated temporary city destination is supplied', async () => {
    const eta = new EtaService(20);
    const saved = { ...profile, city: 'Bengaluru', latitude: new Prisma.Decimal('12.971600'), longitude: new Prisma.Decimal('77.594600'), deliveryAddress: '14 MG Road, Bengaluru' } as UserProfile;
    const destination = { city: 'Delhi' as const, deliveryAddress: '24 Connaught Place, New Delhi' };
    expect(eta.calculate(saved, restaurant, 12).distanceKm).toBe(0);
    const temporary = profileAtDestination(saved, destination);
    expect(temporary.latitude).toBeNull();
    expect(temporary.longitude).toBeNull();
    expect(temporary.deliveryAddress).toBe(destination.deliveryAddress);
    expect(saved.deliveryAddress).toBe('14 MG Road, Bengaluru');
    expect(eta.calculate(temporary, restaurant, 12).distanceKm).toBeGreaterThan(1000);
    const menu = new MenuService({} as never, eta);
    expect(menu.filterDishes([dish()], saved, restaurant, { ...filters, destination })[0]?.eta.distanceKm).toBeGreaterThan(1000);
    const cart = new CartService({} as never, eta);
    const loaded = { id: 'cart-1', userId: 'user-1', restaurant: { ...restaurant, name: 'Test restaurant' }, items: [{ id: 'item-1', dishId: 'D0001', quantity: 1, dish: dish() }] };
    const view = await cart.summary({} as never, 'user-1', loaded.id, saved, loaded as never, destination);
    expect(view.eta?.distanceKm).toBeGreaterThan(1000);
    expect(view.deliveryAddress).toBe(destination.deliveryAddress);
    expect(view.destinationApproximate).toBe(true);
  });
  it('rejects invalid speed and missing location', () => {
    expect(() => new EtaService(0)).toThrow();
    expect(() => new EtaService().calculate({ city: null, latitude: null, longitude: null }, restaurant, 10)).toThrow();
  });
  it('enforces stored diet even if the request asks for a broader diet', () => {
    expect(dishIssues(dish({ vegType: 'nonveg' }), profile, { diet: 'nonveg' })).toContain('DIET_INCOMPATIBLE');
    expect(dishIssues(dish({ vegType: 'egg' }), { ...profile, diet: 'eggetarian' } as UserProfile)).toEqual([]);
    expect(dishIssues(dish({ vegType: 'egg' }), { ...profile, diet: 'jain' } as UserProfile)).toContain('DIET_INCOMPATIBLE');
    expect(dishIssues(dish({ vegType: 'nonveg' }), { ...profile, diet: 'nonveg' } as UserProfile)).toEqual([]);
  });
  it('fails closed for stored, requested, and unknown catalogue allergens', () => {
    expect(dishIssues(dish({ allergens: ['peanut'] }), profile)).toContain('ALLERGEN_CONFLICT');
    expect(dishIssues(dish({ allergens: ['dairy'] }), profile, { allergens: ['milk'] })).toContain('ALLERGEN_CONFLICT');
    expect(dishIssues(dish({ allergens: ['mystery'] }), profile)).toContain('ALLERGEN_CONFLICT');
    expect(() => dishIssues(dish(), profile, { allergens: ['mystery'] })).toThrow();
  });
  it('applies price, spice level zero, rating, search and ETA to one dish', () => {
    const eta = new EtaService();
    const menu = new MenuService({} as never, eta);
    const selected = menu.filterDishes([dish(), dish({ id: 'D0002', price: new Prisma.Decimal('400.00') })], profile, restaurant, { ...filters, maxPrice: 200, spiceLevel: 0, minRating: 4, search: 'safe', maxEtaMinutes: 12 });
    expect(selected.map((item) => item.id)).toEqual(['D0001']);
    expect(menu.filterDishes([dish()], profile, { ...restaurant, isOpen: false } as Restaurant, filters)[0]?.available).toBe(false);
  });
  it('ranks eligible dishes by saved spice preference without making it a hard safety filter', () => {
    const menu = new MenuService({} as never, new EtaService());
    const preferred = { ...profile, preferredSpiceLevel: 5 } as UserProfile;
    const ranked = menu.filterDishes([dish({ id: 'D0001', spiceLevel: 2 }), dish({ id: 'D0002', spiceLevel: 5 }), dish({ id: 'D0003', spiceLevel: 4 })], preferred, restaurant, filters);
    expect(ranked.map((item) => item.id)).toEqual(['D0002', 'D0003', 'D0001']);
    expect(menu.filterDishes([dish({ spiceLevel: 2 })], preferred, restaurant, filters)).toHaveLength(1);
    expect(menu.filterDishes([dish({ spiceLevel: 2 })], preferred, restaurant, { ...filters, spiceLevel: 5 })).toHaveLength(0);
  });
  it('prioritizes the saved budget as a soft preference unless a temporary price filter is explicit', () => {
    const menu = new MenuService({} as never, new EtaService());
    const options = [dish({ id: 'D0001', price: new Prisma.Decimal('400.00') }), dish({ id: 'D0002', price: new Prisma.Decimal('200.00') })];
    expect(menu.filterDishes(options, profile, restaurant, filters).map((item) => item.id)).toEqual(['D0002', 'D0001']);
    expect(menu.filterDishes(options, profile, restaurant, { ...filters, budget: 500 }).map((item) => item.id)).toEqual(['D0001', 'D0002']);
  });
  it('rejects invalid quantities and accepts zero only for update', () => {
    expect(addCartItemSchema.safeParse({ dishId: 'D0001', quantity: 0 }).success).toBe(false);
    expect(addCartItemSchema.safeParse({ dishId: 'D0001', quantity: 100 }).success).toBe(false);
    expect(updateCartItemSchema.safeParse({ quantity: 0 }).success).toBe(true);
    expect(updateCartItemSchema.safeParse({ quantity: 1.5 }).success).toBe(false);
  });
});

describe('order simulator transition schedule', () => {
  const timing = { acceptedSeconds: 15, preparingSeconds: 30, outForDeliverySeconds: 90, deliveredSeconds: 150 };
  it('follows every permitted transition and stops in terminal states', () => {
    expect(nextTransition('PLACED', timing)).toEqual({ status: 'ACCEPTED', offsetSeconds: 30 });
    expect(nextTransition('ACCEPTED', timing)).toEqual({ status: 'PREPARING', offsetSeconds: 90 });
    expect(nextTransition('PREPARING', timing)).toEqual({ status: 'OUT_FOR_DELIVERY', offsetSeconds: 150 });
    expect(nextTransition('OUT_FOR_DELIVERY', timing)).toEqual({ status: 'DELIVERED', offsetSeconds: null });
    expect(nextTransition('CANCELLED', timing)).toBeNull();
    expect(nextTransition('DELIVERED', timing)).toBeNull();
  });
});
