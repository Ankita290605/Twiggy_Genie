import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  CANONICAL_ALLERGENS,
  DISH_VEG_TYPES,
  SUPPORTED_CITIES,
} from '../src/shared/constants/domain.js';
import {
  isValidLatitude,
  isValidLongitude,
  isValidMonetaryAmount,
} from '../src/shared/utils/domain.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const restaurantRecordSchema = z
  .object({
    id: z.string().trim().regex(/^R\d{3,}$/, 'Restaurant id must look like R001'),
    name: z.string().trim().min(1).max(200),
    city: z.enum(SUPPORTED_CITIES),
    cuisine: z.string().trim().min(1).max(100),
    // Preserve descriptions verbatim (including any untrusted/prompt-injection text as plain data).
    description: z.string().min(1),
    lat: z.number().finite().refine(isValidLatitude, 'Invalid latitude'),
    lng: z.number().finite().refine(isValidLongitude, 'Invalid longitude'),
    rating: z.number().finite().min(0).max(5),
    open_hours: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/, 'open_hours must be formatted as HH:MM-HH:MM'),
    is_open: z.boolean(),
    price_band: z.number().int().min(1).max(4),
  })
  .strict();

export const dishRecordSchema = z
  .object({
    id: z.string().trim().regex(/^D\d{4,}$/, 'Dish id must look like D0001'),
    restaurant_id: z.string().trim().regex(/^R\d{3,}$/, 'restaurant_id must look like R001'),
    name: z.string().trim().min(1).max(200),
    veg_type: z.enum(DISH_VEG_TYPES),
    jain_friendly: z.boolean(),
    // Actual dataset includes spice_level 0..5 (e.g., mild/dessert items use 0).
    spice_level: z.number().int().min(0).max(5),
    allergens: z.array(z.enum(CANONICAL_ALLERGENS)),
    price: z.number().finite().refine(isValidMonetaryAmount, 'Invalid dish price'),
    prep_minutes: z.number().int().positive(),
    rating: z.number().finite().min(0).max(5),
  })
  .strict();

export type RestaurantDatasetRecord = z.infer<typeof restaurantRecordSchema>;
export type DishDatasetRecord = z.infer<typeof dishRecordSchema>;

export interface DatasetValidationStats {
  restaurantsCount: number;
  dishesCount: number;
  closedRestaurantsCount: number;
  citiesCount: number;
  cities: Record<string, number>;
  allergensSeen: string[];
  vegTypeCounts: Record<string, number>;
  jainFriendlyCount: number;
  minDishesPerRestaurant: number;
  maxDishesPerRestaurant: number;
}

export interface ValidatedDataset {
  datasetDir: string;
  restaurants: RestaurantDatasetRecord[];
  dishes: DishDatasetRecord[];
  stats: DatasetValidationStats;
}

export function resolveDatasetDir(explicitDir?: string): string {
  const candidates = [
    explicitDir,
    process.env.DATASET_DIR,
    path.resolve(__dirname, '../../../dataset'),
    path.resolve(process.cwd(), 'dataset'),
    path.resolve(process.cwd(), '../../dataset'),
  ].filter((value): value is string => typeof value === 'string' && value.length > 0);

  for (const candidate of candidates) {
    const restaurantsPath = path.join(candidate, 'restaurants.json');
    const dishesPath = path.join(candidate, 'dishes.json');
    if (fs.existsSync(restaurantsPath) && fs.existsSync(dishesPath)) {
      return candidate;
    }
  }

  throw new Error(
    `Could not locate dataset files (restaurants.json and dishes.json). Checked:\n${candidates
      .map((dir) => `  - ${dir}`)
      .join('\n')}`,
  );
}

function readJsonArray(filePath: string): unknown[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected JSON array in ${filePath}.`);
  }
  return parsed;
}

export function validateDatasetRecords(
  rawRestaurants: unknown[],
  rawDishes: unknown[],
  datasetDir = 'in-memory',
): ValidatedDataset {
  const restaurantsResult = z.array(restaurantRecordSchema).safeParse(rawRestaurants);
  if (!restaurantsResult.success) {
    const preview = restaurantsResult.error.issues
      .slice(0, 10)
      .map((i) => `restaurants[${i.path.join('.')}]: ${i.message}`)
      .join('\n');
    throw new Error(`Restaurant dataset validation failed:\n${preview}`);
  }

  const dishesResult = z.array(dishRecordSchema).safeParse(rawDishes);
  if (!dishesResult.success) {
    const preview = dishesResult.error.issues
      .slice(0, 10)
      .map((i) => `dishes[${i.path.join('.')}]: ${i.message}`)
      .join('\n');
    throw new Error(`Dish dataset validation failed:\n${preview}`);
  }

  const restaurants = restaurantsResult.data;
  const dishes = dishesResult.data;

  const restaurantIds = new Set<string>();
  const duplicateRestaurantIds: string[] = [];
  for (const restaurant of restaurants) {
    if (restaurantIds.has(restaurant.id)) {
      duplicateRestaurantIds.push(restaurant.id);
    }
    restaurantIds.add(restaurant.id);
  }
  if (duplicateRestaurantIds.length > 0) {
    throw new Error(
      `Duplicate restaurant IDs detected: ${duplicateRestaurantIds.slice(0, 10).join(', ')}`,
    );
  }

  const dishIds = new Set<string>();
  const duplicateDishIds: string[] = [];
  const orphanDishIds: string[] = [];
  const dishesPerRestaurant = new Map<string, number>();

  for (const id of restaurantIds) {
    dishesPerRestaurant.set(id, 0);
  }

  for (const dish of dishes) {
    if (dishIds.has(dish.id)) {
      duplicateDishIds.push(dish.id);
    }
    dishIds.add(dish.id);

    if (!restaurantIds.has(dish.restaurant_id)) {
      orphanDishIds.push(`${dish.id}->${dish.restaurant_id}`);
    } else {
      dishesPerRestaurant.set(
        dish.restaurant_id,
        (dishesPerRestaurant.get(dish.restaurant_id) ?? 0) + 1,
      );
    }
  }

  if (duplicateDishIds.length > 0) {
    throw new Error(`Duplicate dish IDs detected: ${duplicateDishIds.slice(0, 10).join(', ')}`);
  }
  if (orphanDishIds.length > 0) {
    throw new Error(
      `Orphan dishes referencing unknown restaurants: ${orphanDishIds.slice(0, 10).join(', ')}`,
    );
  }

  const cities: Record<string, number> = {};
  let closedRestaurantsCount = 0;
  for (const restaurant of restaurants) {
    cities[restaurant.city] = (cities[restaurant.city] ?? 0) + 1;
    if (!restaurant.is_open) {
      closedRestaurantsCount += 1;
    }
  }

  const allergensSet = new Set<string>();
  const vegTypeCounts: Record<string, number> = {};
  let jainFriendlyCount = 0;
  for (const dish of dishes) {
    vegTypeCounts[dish.veg_type] = (vegTypeCounts[dish.veg_type] ?? 0) + 1;
    if (dish.jain_friendly) {
      jainFriendlyCount += 1;
    }
    for (const allergen of dish.allergens) {
      allergensSet.add(allergen);
    }
  }

  const counts = Array.from(dishesPerRestaurant.values());

  return {
    datasetDir,
    restaurants,
    dishes,
    stats: {
      restaurantsCount: restaurants.length,
      dishesCount: dishes.length,
      closedRestaurantsCount,
      citiesCount: Object.keys(cities).length,
      cities,
      allergensSeen: Array.from(allergensSet).sort(),
      vegTypeCounts,
      jainFriendlyCount,
      minDishesPerRestaurant: counts.length > 0 ? Math.min(...counts) : 0,
      maxDishesPerRestaurant: counts.length > 0 ? Math.max(...counts) : 0,
    },
  };
}

export function loadAndValidateDataset(explicitDir?: string): ValidatedDataset {
  const datasetDir = resolveDatasetDir(explicitDir);
  const rawRestaurants = readJsonArray(path.join(datasetDir, 'restaurants.json'));
  const rawDishes = readJsonArray(path.join(datasetDir, 'dishes.json'));
  return validateDatasetRecords(rawRestaurants, rawDishes, datasetDir);
}
