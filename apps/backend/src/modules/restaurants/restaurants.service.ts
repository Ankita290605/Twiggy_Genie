import { Prisma, type Dish, type PrismaClient, type Restaurant, type UserProfile } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';
import { normalizeAllergens } from '../../shared/utils/domain.js';
import { EtaService } from '../commerce/eta.service.js';
import { profileAtDestination, type DestinationOverride } from '../commerce/destination.js';
import { dishIssues, getCommerceProfile, type DishLimits } from '../commerce/safety.js';
import type { MenuFilters, RestaurantFilters } from './restaurants.schemas.js';

type DestinationFilters = { destination?: DestinationOverride };
function limits(filters: MenuFilters): DishLimits {
  return { diet: filters.diet, allergens: filters.allergens, maxPrice: filters.maxPrice !== undefined && filters.budget !== undefined ? Math.min(filters.maxPrice, filters.budget) : filters.maxPrice ?? filters.budget, spiceLevel: filters.spiceLevel, minRating: filters.minRating, search: filters.search };
}

function restaurantView(restaurant: Restaurant) {
  return { id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine, description: restaurant.description, rating: Number(restaurant.rating), isOpen: restaurant.isOpen, orderable: restaurant.isOpen, priceBand: restaurant.priceBand, openHours: restaurant.openHours };
}

export class MenuService {
  constructor(private readonly prisma: PrismaClient, private readonly eta: EtaService) {}

  async findDish(userId: string, dishId: string, filters: MenuFilters & DestinationFilters) {
    const [profile, dish] = await Promise.all([getCommerceProfile(this.prisma, userId), this.prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } })]);
    if (!dish) throw AppError.notFound('Dish not found.', 'DISH_NOT_FOUND');
    normalizeAllergens([...(profile.allergens ?? []), ...(filters.allergens ?? [])]);
    const items = this.filterDishes([dish], profile, dish.restaurant, filters);
    return { restaurant: restaurantView(dish.restaurant), defaultBudget: profile.defaultBudget?.toFixed(2) ?? null, items, page: 1, limit: 1, hasMore: false };
  }

  async list(userId: string, restaurantId: string, filters: MenuFilters & DestinationFilters) {
    const [profile, restaurant] = await Promise.all([getCommerceProfile(this.prisma, userId), this.prisma.restaurant.findUnique({ where: { id: restaurantId } })]);
    if (!restaurant) throw AppError.notFound('Restaurant not found.', 'RESTAURANT_NOT_FOUND');
    normalizeAllergens([...(profile.allergens ?? []), ...(filters.allergens ?? [])]);
    const dishes = await this.prisma.dish.findMany({ where: { restaurantId }, orderBy: { id: 'asc' }, take: 5000 });
    const eligible = this.filterDishes(dishes, profile, restaurant, filters);
    const start = (filters.page - 1) * filters.limit;
    return { restaurant: restaurantView(restaurant), defaultBudget: profile.defaultBudget?.toFixed(2) ?? null, items: eligible.slice(start, start + filters.limit), page: filters.page, limit: filters.limit, hasMore: eligible.length > start + filters.limit };
  }

  filterDishes(dishes: Dish[], profile: UserProfile, restaurant: Restaurant, filters: MenuFilters & DestinationFilters) {
    const selected: ReturnType<MenuService['dishView']>[] = [];
    const rule = limits(filters);
    for (const dish of dishes) {
      if (dishIssues(dish, profile, rule).length > 0) continue;
      const eta = this.eta.calculate(profileAtDestination(profile, filters.destination), restaurant, dish.prepMinutes);
      if (filters.maxEtaMinutes !== undefined && eta.estimatedDeliveryMinutes > filters.maxEtaMinutes) continue;
      selected.push(this.dishView(dish, eta, restaurant.isOpen));
    }
    const savedBudget = filters.budget === undefined && filters.maxPrice === undefined ? profile.defaultBudget : null;
    const savedSpice = filters.spiceLevel === undefined ? profile.preferredSpiceLevel : null;
    if (savedBudget != null || savedSpice != null) {
      selected.sort((a, b) => {
        const budgetRank = savedBudget == null ? 0 : Number(new Prisma.Decimal(a.price).gt(savedBudget)) - Number(new Prisma.Decimal(b.price).gt(savedBudget));
        const spiceRank = savedSpice == null ? 0 : Math.abs(a.spiceLevel - savedSpice) - Math.abs(b.spiceLevel - savedSpice);
        return budgetRank || spiceRank || a.id.localeCompare(b.id);
      });
    }
    return selected;
  }

  private dishView(dish: Dish, eta: ReturnType<EtaService['calculate']>, isOpen: boolean) {
    return { id: dish.id, restaurantId: dish.restaurantId, name: dish.name, vegType: dish.vegType, jainFriendly: dish.jainFriendly, spiceLevel: dish.spiceLevel, allergens: dish.allergens, price: dish.price.toFixed(2), rating: Number(dish.rating), prepMinutes: dish.prepMinutes, available: isOpen, eta };
  }
}

export class RestaurantService {
  constructor(private readonly prisma: PrismaClient, private readonly menu: MenuService) {}

  async get(userId: string, id: string) {
    await getCommerceProfile(this.prisma, userId);
    const restaurant = await this.prisma.restaurant.findUnique({ where: { id } });
    if (!restaurant) throw AppError.notFound('Restaurant not found.', 'RESTAURANT_NOT_FOUND');
    return restaurantView(restaurant);
  }

  async search(userId: string, filters: RestaurantFilters & DestinationFilters) {
    const profile = await getCommerceProfile(this.prisma, userId);
    normalizeAllergens([...(profile.allergens ?? []), ...(filters.allergens ?? [])]);
    const city = filters.destination?.city ?? filters.city ?? profile.city ?? undefined;
    const where: Prisma.RestaurantWhereInput = {
      ...(city ? { city } : {}),
      ...(filters.cuisine ? { cuisine: { contains: filters.cuisine, mode: 'insensitive' } } : {}),
      ...(filters.open !== undefined ? { isOpen: filters.open } : filters.includeClosed ? {} : { isOpen: true }),
      ...(filters.search ? { OR: [{ name: { contains: filters.search, mode: 'insensitive' } }, { cuisine: { contains: filters.search, mode: 'insensitive' } }, { description: { contains: filters.search, mode: 'insensitive' } }, { dishes: { some: { name: { contains: filters.search, mode: 'insensitive' } } } }] } : {}),
      ...(filters.minRating !== undefined ? { rating: { gte: filters.minRating } } : {}),
    };
    const needed = filters.page * filters.limit + 1;
    // Ranking by a saved cuisine must consider the whole bounded catalogue;
    // stopping after the first page can hide later preferred restaurants.
    const rankByPreference = profile.preferredCuisines.length > 0 && !filters.cuisine;
    const matched: Array<{ restaurant: ReturnType<typeof restaurantView>; matchingDishes: ReturnType<MenuService['filterDishes']> }> = [];
    let afterId: string | undefined;
    while (matched.length < needed || rankByPreference) {
      const batch: Restaurant[] = await this.prisma.restaurant.findMany({ where: { ...where, ...(afterId ? { id: { gt: afterId } } : {}) }, orderBy: { id: 'asc' }, take: 50 });
      if (batch.length === 0) break;
      afterId = batch[batch.length - 1]?.id;
      const dishes = await this.prisma.dish.findMany({ where: { restaurantId: { in: batch.map((r) => r.id) } }, orderBy: [{ restaurantId: 'asc' }, { id: 'asc' }], take: 10000 });
      const grouped = new Map<string, Dish[]>();
      for (const dish of dishes) grouped.set(dish.restaurantId, [...(grouped.get(dish.restaurantId) ?? []), dish]);
      for (const restaurant of batch) {
        const restaurantMatchesSearch = filters.search !== undefined && [restaurant.name, restaurant.cuisine, restaurant.description].some((value) => value.toLowerCase().includes(filters.search!.toLowerCase()));
        const dishFilters = { ...filters, minRating: undefined, search: restaurantMatchesSearch ? undefined : filters.search };
        const compatible = this.menu.filterDishes(grouped.get(restaurant.id) ?? [], profile, restaurant, dishFilters);
        if (compatible.length > 0) matched.push({ restaurant: restaurantView(restaurant), matchingDishes: compatible.slice(0, 3) });
      }
      if (batch.length < 50) break;
    }
    if (rankByPreference) matched.sort((a, b) => {
      const preferred = (cuisine: string) => profile.preferredCuisines.some((item) => cuisine.toLowerCase().includes(item.toLowerCase()));
      return Number(preferred(b.restaurant.cuisine)) - Number(preferred(a.restaurant.cuisine)) || a.restaurant.id.localeCompare(b.restaurant.id);
    });
    const start = (filters.page - 1) * filters.limit;
    return { items: matched.slice(start, start + filters.limit), page: filters.page, limit: filters.limit, hasMore: matched.length > start + filters.limit, defaultBudget: profile.defaultBudget?.toFixed(2) ?? null };
  }
}
