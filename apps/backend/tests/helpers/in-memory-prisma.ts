import crypto from 'node:crypto';
import {
  Prisma,
  type AccountType,
  type Dish,
  type DishVegType,
  type LocationSource,
  type PrismaClient,
  type Restaurant,
  type User,
  type UserDiet,
  type UserProfile,
} from '@prisma/client';

function cloneUser(user: User): User {
  return { ...user };
}

function cloneProfile(profile: UserProfile): UserProfile {
  return {
    ...profile,
    allergens: [...profile.allergens],
    preferredCuisines: [...profile.preferredCuisines],
    dislikedIngredients: [...profile.dislikedIngredients],
  };
}

function cloneRestaurant(restaurant: Restaurant): Restaurant {
  return { ...restaurant };
}

function cloneDish(dish: Dish): Dish {
  return {
    ...dish,
    allergens: [...dish.allergens],
  };
}

function makeKnownError(code: string, message: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: '6.19.3',
  });
}

function toDecimal(value: Prisma.Decimal | string | number): Prisma.Decimal {
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

function toNullableDecimal(
  value: Prisma.Decimal | string | number | null | undefined,
): Prisma.Decimal | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toDecimal(value);
}

/**
 * Lightweight in-memory Prisma double used exclusively for unit and mocked-HTTP tests.
 * Real PostgreSQL integration tests should run against TEST_DATABASE_URL instead.
 */
export class InMemoryPrisma {
  public readonly users = new Map<string, User>();
  public readonly profiles = new Map<string, UserProfile>();
  public readonly restaurants = new Map<string, Restaurant>();
  public readonly dishes = new Map<string, Dish>();
  public readonly operationOrder: string[] = [];

  public readonly client: PrismaClient;

  constructor() {
    const users = this.users;
    const profiles = this.profiles;
    const restaurants = this.restaurants;
    const dishes = this.dishes;
    const operationOrder = this.operationOrder;

    const fakeClient = {
      user: {
        create: async (args: {
          data: {
            id?: string;
            name: string;
            email: string;
            passwordHash: string;
            accountType?: AccountType;
            profile?: {
              create: {
                deliveryAddress?: string | null;
                city?: string | null;
                latitude?: Prisma.Decimal | string | number | null;
                longitude?: Prisma.Decimal | string | number | null;
                locationSource?: LocationSource | null;
                diet?: UserDiet;
                allergens?: string[];
                defaultBudget?: Prisma.Decimal | string | number | null;
              };
            };
          };
          include?: { profile?: boolean };
        }) => {
          for (const existing of users.values()) {
            if (existing.email === args.data.email) {
              throw makeKnownError('P2002', 'Unique constraint failed on email');
            }
          }
          const now = new Date();
          const user: User = {
            id: args.data.id ?? crypto.randomUUID(),
            name: args.data.name,
            email: args.data.email,
            passwordHash: args.data.passwordHash,
            accountType: args.data.accountType ?? 'standard',
            createdAt: now,
            updatedAt: now,
          };
          users.set(user.id, user);

          let createdProfile: UserProfile | null = null;
          if (args.data.profile?.create) {
            const p = args.data.profile.create;
            createdProfile = {
              userId: user.id,
              deliveryAddress: p.deliveryAddress ?? null,
              city: p.city ?? null,
              latitude: toNullableDecimal(p.latitude),
              longitude: toNullableDecimal(p.longitude),
              locationSource: p.locationSource ?? null,
              diet: p.diet ?? 'veg',
              allergens: [...(p.allergens ?? [])],
              defaultBudget: toNullableDecimal(p.defaultBudget),
              preferredSpiceLevel: null,
              preferredCuisines: [],
              dislikedIngredients: [],
              genieLeaseToken: null,
              genieLeaseUntil: null,
              createdAt: now,
              updatedAt: now,
            };
            profiles.set(user.id, createdProfile);
          }

          if (args.include?.profile) {
            return {
              ...cloneUser(user),
              profile: createdProfile ? cloneProfile(createdProfile) : null,
            };
          }
          return cloneUser(user);
        },

        findUnique: async (args: {
          where: { id?: string; email?: string };
          include?: { profile?: boolean };
        }) => {
          let found: User | undefined;
          if (args.where.id !== undefined) {
            found = users.get(args.where.id);
          } else if (args.where.email !== undefined) {
            for (const u of users.values()) {
              if (u.email === args.where.email) {
                found = u;
                break;
              }
            }
          }
          if (!found) {
            return null;
          }
          if (args.include?.profile) {
            const profile = profiles.get(found.id);
            return {
              ...cloneUser(found),
              profile: profile ? cloneProfile(profile) : null,
            };
          }
          return cloneUser(found);
        },
      },

      userProfile: {
        findUnique: async (args: { where: { userId: string } }) => {
          const found = profiles.get(args.where.userId);
          return found ? cloneProfile(found) : null;
        },

        update: async (args: {
          where: { userId: string };
          data: Partial<{
            deliveryAddress: string | null;
            city: string | null;
            latitude: Prisma.Decimal | string | number | null;
            longitude: Prisma.Decimal | string | number | null;
            locationSource: LocationSource | null;
            diet: UserDiet;
            allergens: string[];
            defaultBudget: Prisma.Decimal | string | number | null;
          }>;
        }) => {
          const existing = profiles.get(args.where.userId);
          if (!existing) {
            throw makeKnownError('P2025', 'Record to update not found.');
          }
          const updated: UserProfile = {
            ...existing,
            ...(args.data.deliveryAddress !== undefined
              ? { deliveryAddress: args.data.deliveryAddress }
              : {}),
            ...(args.data.city !== undefined ? { city: args.data.city } : {}),
            ...(args.data.latitude !== undefined
              ? { latitude: toNullableDecimal(args.data.latitude) }
              : {}),
            ...(args.data.longitude !== undefined
              ? { longitude: toNullableDecimal(args.data.longitude) }
              : {}),
            ...(args.data.locationSource !== undefined
              ? { locationSource: args.data.locationSource }
              : {}),
            ...(args.data.diet !== undefined ? { diet: args.data.diet } : {}),
            ...(args.data.allergens !== undefined
              ? { allergens: [...args.data.allergens] }
              : {}),
            ...(args.data.defaultBudget !== undefined
              ? { defaultBudget: toNullableDecimal(args.data.defaultBudget) }
              : {}),
            updatedAt: new Date(),
          };
          profiles.set(args.where.userId, updated);
          return cloneProfile(updated);
        },
      },

      restaurant: {
        upsert: async (args: {
          where: { id: string };
          create: {
            id: string;
            name: string;
            city: string;
            cuisine: string;
            description: string;
            lat: Prisma.Decimal | string | number;
            lng: Prisma.Decimal | string | number;
            rating: Prisma.Decimal | string | number;
            openHours: string;
            isOpen: boolean;
            priceBand: number;
          };
          update: {
            name: string;
            city: string;
            cuisine: string;
            description: string;
            lat: Prisma.Decimal | string | number;
            lng: Prisma.Decimal | string | number;
            rating: Prisma.Decimal | string | number;
            openHours: string;
            isOpen: boolean;
            priceBand: number;
          };
        }) => {
          operationOrder.push(`restaurant:${args.where.id}`);
          const now = new Date();
          const existing = restaurants.get(args.where.id);
          const record: Restaurant = existing
            ? {
                ...existing,
                name: args.update.name,
                city: args.update.city,
                cuisine: args.update.cuisine,
                description: args.update.description,
                lat: toDecimal(args.update.lat),
                lng: toDecimal(args.update.lng),
                rating: toDecimal(args.update.rating),
                openHours: args.update.openHours,
                isOpen: args.update.isOpen,
                priceBand: args.update.priceBand,
                updatedAt: now,
              }
            : {
                id: args.create.id,
                name: args.create.name,
                city: args.create.city,
                cuisine: args.create.cuisine,
                description: args.create.description,
                lat: toDecimal(args.create.lat),
                lng: toDecimal(args.create.lng),
                rating: toDecimal(args.create.rating),
                openHours: args.create.openHours,
                isOpen: args.create.isOpen,
                priceBand: args.create.priceBand,
                createdAt: now,
                updatedAt: now,
              };
          restaurants.set(record.id, record);
          return cloneRestaurant(record);
        },
      },

      dish: {
        upsert: async (args: {
          where: { id: string };
          create: {
            id: string;
            restaurantId: string;
            name: string;
            vegType: DishVegType;
            jainFriendly: boolean;
            spiceLevel: number;
            allergens: string[];
            price: Prisma.Decimal | string | number;
            prepMinutes: number;
            rating: Prisma.Decimal | string | number;
          };
          update: {
            restaurantId: string;
            name: string;
            vegType: DishVegType;
            jainFriendly: boolean;
            spiceLevel: number;
            allergens: string[];
            price: Prisma.Decimal | string | number;
            prepMinutes: number;
            rating: Prisma.Decimal | string | number;
          };
        }) => {
          operationOrder.push(`dish:${args.where.id}`);
          const targetRestaurantId = dishes.has(args.where.id)
            ? args.update.restaurantId
            : args.create.restaurantId;
          if (!restaurants.has(targetRestaurantId)) {
            throw makeKnownError('P2003', `Missing restaurant ${targetRestaurantId}`);
          }
          const now = new Date();
          const existing = dishes.get(args.where.id);
          const record: Dish = existing
            ? {
                ...existing,
                restaurantId: args.update.restaurantId,
                name: args.update.name,
                vegType: args.update.vegType,
                jainFriendly: args.update.jainFriendly,
                spiceLevel: args.update.spiceLevel,
                allergens: [...args.update.allergens],
                price: toDecimal(args.update.price),
                prepMinutes: args.update.prepMinutes,
                rating: toDecimal(args.update.rating),
                updatedAt: now,
              }
            : {
                id: args.create.id,
                restaurantId: args.create.restaurantId,
                name: args.create.name,
                vegType: args.create.vegType,
                jainFriendly: args.create.jainFriendly,
                spiceLevel: args.create.spiceLevel,
                allergens: [...args.create.allergens],
                price: toDecimal(args.create.price),
                prepMinutes: args.create.prepMinutes,
                rating: toDecimal(args.create.rating),
                createdAt: now,
                updatedAt: now,
              };
          dishes.set(record.id, record);
          return cloneDish(record);
        },
      },

      $transaction: async <T>(operations: Promise<T>[]): Promise<T[]> => Promise.all(operations),
      $queryRaw: async () => [{ '?column?': 1 }],
      $disconnect: async () => undefined,
    };

    this.client = fakeClient as unknown as PrismaClient;
  }
}
