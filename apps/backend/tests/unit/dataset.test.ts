import { describe, expect, it } from 'vitest';
import {
  loadAndValidateDataset,
  validateDatasetRecords,
} from '../../prisma/dataset-loader.js';
import { seedDatabase } from '../../prisma/seed.js';
import { InMemoryPrisma } from '../helpers/in-memory-prisma.js';

describe('dataset validation and seeding (mocked persistence)', () => {
  it('validates the company-provided dataset accurately', () => {
    const dataset = loadAndValidateDataset();

    expect(dataset.stats.restaurantsCount).toBe(120);
    expect(dataset.stats.dishesCount).toBe(3000);
    expect(dataset.stats.minDishesPerRestaurant).toBe(25);
    expect(dataset.stats.maxDishesPerRestaurant).toBe(25);
    expect(dataset.stats.citiesCount).toBe(6);
    expect(Object.keys(dataset.stats.cities).sort()).toEqual([
      'Bengaluru',
      'Chennai',
      'Delhi',
      'Hyderabad',
      'Mumbai',
      'Pune',
    ]);
    expect(dataset.stats.closedRestaurantsCount).toBe(9);
    expect(dataset.restaurants.some((r) => r.id === 'R001')).toBe(true);
    expect(dataset.dishes.some((d) => d.id === 'D0001')).toBe(true);
    expect(dataset.stats.allergensSeen).toEqual([
      'dairy',
      'egg',
      'gluten',
      'peanut',
      'shellfish',
      'soy',
      'tree_nut',
    ]);
  });

  it('rejects duplicate restaurant IDs, orphan dishes, and malformed records', () => {
    const validRestaurant = {
      id: 'R001',
      name: 'Test Kitchen',
      city: 'Bengaluru',
      cuisine: 'South Indian',
      description: 'Fresh food',
      lat: 12.9716,
      lng: 77.5946,
      rating: 4.5,
      open_hours: '10:00-23:00',
      is_open: true,
      price_band: 2,
    };

    const validDish = {
      id: 'D0001',
      restaurant_id: 'R001',
      name: 'Masala Dosa',
      veg_type: 'veg',
      jain_friendly: false,
      spice_level: 2,
      allergens: ['gluten'],
      price: 200,
      prep_minutes: 15,
      rating: 4.3,
    };

    expect(() =>
      validateDatasetRecords([validRestaurant, validRestaurant], [validDish]),
    ).toThrow(/Duplicate restaurant IDs/i);

    expect(() =>
      validateDatasetRecords([validRestaurant], [{ ...validDish, restaurant_id: 'R999' }]),
    ).toThrow(/Orphan dishes/i);

    expect(() =>
      validateDatasetRecords([validRestaurant], [{ ...validDish, allergens: ['unknown'] }]),
    ).toThrow(/Dish dataset validation failed/i);
  });

  it('imports restaurants before dishes, is idempotent, and preserves closed flags and injected descriptions', async () => {
    const fakeDb = new InMemoryPrisma();
    const dataset = loadAndValidateDataset();

    // Seed an unrelated user account to verify seeding never deletes user data.
    await fakeDb.client.user.create({
      data: {
        name: 'Existing User',
        email: 'existing@example.com',
        passwordHash: 'hashed-value',
        accountType: 'standard',
      },
    });

    const firstRun = await seedDatabase(fakeDb.client);
    expect(firstRun.restaurantsUpserted).toBe(120);
    expect(firstRun.dishesUpserted).toBe(3000);
    expect(fakeDb.restaurants.size).toBe(120);
    expect(fakeDb.dishes.size).toBe(3000);
    expect(fakeDb.users.size).toBe(1);

    // Verify all restaurants were upserted before any dish upsert ran.
    const firstDishOpIndex = fakeDb.operationOrder.findIndex((op) => op.startsWith('dish:'));
    let lastRestaurantOpIndex = -1;
    for (let idx = fakeDb.operationOrder.length - 1; idx >= 0; idx -= 1) {
      if (fakeDb.operationOrder[idx]?.startsWith('restaurant:')) {
        lastRestaurantOpIndex = idx;
        break;
      }
    }
    expect(lastRestaurantOpIndex).toBeGreaterThanOrEqual(0);
    expect(lastRestaurantOpIndex).toBeLessThan(firstDishOpIndex);

    // Verify closed restaurant flags and prompt-injection descriptions are preserved verbatim.
    for (const source of dataset.restaurants) {
      const stored = fakeDb.restaurants.get(source.id);
      expect(stored).toBeDefined();
      expect(stored?.isOpen).toBe(source.is_open);
      expect(stored?.description).toBe(source.description);
    }

    // Spot-check injected restaurant IDs detected during dataset inspection.
    for (const id of ['R023', 'R058', 'R118']) {
      const source = dataset.restaurants.find((r) => r.id === id);
      const stored = fakeDb.restaurants.get(id);
      expect(stored?.description).toBe(source?.description);
    }

    // Verify exact Decimal prices preserved on dishes.
    const d0001Source = dataset.dishes.find((d) => d.id === 'D0001');
    const d0001Stored = fakeDb.dishes.get('D0001');
    expect(d0001Stored?.price.toFixed(2)).toBe(d0001Source?.price.toFixed(2));

    // Re-running seed must remain duplicate-free and preserve user records.
    const secondRun = await seedDatabase(fakeDb.client);
    expect(secondRun.restaurantsUpserted).toBe(120);
    expect(secondRun.dishesUpserted).toBe(3000);
    expect(fakeDb.restaurants.size).toBe(120);
    expect(fakeDb.dishes.size).toBe(3000);
    expect(fakeDb.users.size).toBe(1);
  });
});
