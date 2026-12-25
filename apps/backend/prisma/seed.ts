import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import { loadRootEnv } from '../src/config/load-env.js';
import { toMoneyString } from '../src/shared/utils/domain.js';
import { loadAndValidateDataset, type ValidatedDataset } from './dataset-loader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Reuse the single repository-root .env loader without overriding existing env vars.
loadRootEnv();

const RESTAURANT_BATCH_SIZE = 50;
const DISH_BATCH_SIZE = 250;

export interface SeedResult {
  restaurantsUpserted: number;
  dishesUpserted: number;
  durationMs: number;
  stats: ValidatedDataset['stats'];
}

function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Idempotently imports restaurants followed by dishes using batched transactional upserts.
 * Never deletes user records, profiles, or unrelated catalogue rows.
 */
export async function seedDatabase(
  prisma: PrismaClient,
  explicitDatasetDir?: string,
): Promise<SeedResult> {
  const startedAt = Date.now();
  const dataset = loadAndValidateDataset(explicitDatasetDir);

  let restaurantsUpserted = 0;
  for (const batch of chunkArray(dataset.restaurants, RESTAURANT_BATCH_SIZE)) {
    await prisma.$transaction(
      batch.map((restaurant) =>
        prisma.restaurant.upsert({
          where: { id: restaurant.id },
          create: {
            id: restaurant.id,
            name: restaurant.name,
            city: restaurant.city,
            cuisine: restaurant.cuisine,
            description: restaurant.description,
            lat: new Prisma.Decimal(restaurant.lat.toFixed(6)),
            lng: new Prisma.Decimal(restaurant.lng.toFixed(6)),
            rating: new Prisma.Decimal(restaurant.rating.toFixed(1)),
            openHours: restaurant.open_hours,
            isOpen: restaurant.is_open,
            priceBand: restaurant.price_band,
          },
          update: {
            name: restaurant.name,
            city: restaurant.city,
            cuisine: restaurant.cuisine,
            description: restaurant.description,
            lat: new Prisma.Decimal(restaurant.lat.toFixed(6)),
            lng: new Prisma.Decimal(restaurant.lng.toFixed(6)),
            rating: new Prisma.Decimal(restaurant.rating.toFixed(1)),
            openHours: restaurant.open_hours,
            isOpen: restaurant.is_open,
            priceBand: restaurant.price_band,
          },
        }),
      ),
    );
    restaurantsUpserted += batch.length;
  }

  let dishesUpserted = 0;
  for (const batch of chunkArray(dataset.dishes, DISH_BATCH_SIZE)) {
    await prisma.$transaction(
      batch.map((dish) =>
        prisma.dish.upsert({
          where: { id: dish.id },
          create: {
            id: dish.id,
            restaurantId: dish.restaurant_id,
            name: dish.name,
            vegType: dish.veg_type,
            jainFriendly: dish.jain_friendly,
            spiceLevel: dish.spice_level,
            allergens: dish.allergens,
            price: new Prisma.Decimal(toMoneyString(dish.price)),
            prepMinutes: dish.prep_minutes,
            rating: new Prisma.Decimal(dish.rating.toFixed(1)),
          },
          update: {
            restaurantId: dish.restaurant_id,
            name: dish.name,
            vegType: dish.veg_type,
            jainFriendly: dish.jain_friendly,
            spiceLevel: dish.spice_level,
            allergens: dish.allergens,
            price: new Prisma.Decimal(toMoneyString(dish.price)),
            prepMinutes: dish.prep_minutes,
            rating: new Prisma.Decimal(dish.rating.toFixed(1)),
          },
        }),
      ),
    );
    dishesUpserted += batch.length;
  }

  return {
    restaurantsUpserted,
    dishesUpserted,
    durationMs: Date.now() - startedAt,
    stats: dataset.stats,
  };
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be set before running the seed script.');
  }

  const prisma = new PrismaClient();
  try {
    const result = await seedDatabase(prisma);
    console.log(
      JSON.stringify(
        {
          status: 'seed_complete',
          restaurantsUpserted: result.restaurantsUpserted,
          dishesUpserted: result.dishesUpserted,
          durationMs: result.durationMs,
          stats: result.stats,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
