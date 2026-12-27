import type { OriginalIntent } from './selection.js';

export const FOLLOWUP_IDS = [2, 8, 15] as const;
export interface RecommendedCard {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  available?: boolean;
}
export interface VerifiedDish {
  id: string;
  name: string;
  restaurantId: string;
  price: number;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  restaurantCity: string;
  restaurantOpen: boolean;
}
export interface Selection { dishId: string; dishName: string; restaurantId: string; restaurantName: string; quantity: number; total: number }

/** Selects only an actual returned card whose current database record meets the unchanged profile. */
export function chooseClarificationDish(intent: OriginalIntent, cards: RecommendedCard[], verified: VerifiedDish[]): Selection | null {
  if (!FOLLOWUP_IDS.includes(intent.id as typeof FOLLOWUP_IDS[number])) return null;
  const byId = new Map(verified.map((dish) => [dish.id, dish]));
  const quantity = intent.id === 2 ? 1 : 2;
  const candidates = cards.flatMap((card) => {
    const dish = byId.get(card.id);
    if (!dish || card.available === false || !dish.restaurantOpen || dish.restaurantCity !== intent.profile.city || card.restaurantId !== dish.restaurantId || !Number.isFinite(dish.price)) return [];
    if (intent.profile.allergens.some((item) => dish.allergens.includes(item))) return [];
    if (intent.profile.diet === 'jain' && (!dish.jainFriendly || dish.vegType !== 'veg')) return [];
    if (intent.profile.diet === 'veg' && dish.vegType !== 'veg') return [];
    if (intent.id === 2 && !/\b(?:idli|upma|khichdi|salad|soup|poha)\b/i.test(dish.name)) return [];
    if (intent.id !== 2 && !/chicken.*biryani/i.test(dish.name)) return [];
    if (intent.profile.budget !== undefined && dish.price * quantity > intent.profile.budget) return [];
    return [{ dishId: dish.id, dishName: dish.name, restaurantId: dish.restaurantId, restaurantName: card.restaurantName, quantity, total: dish.price * quantity }];
  });
  candidates.sort((a, b) => Number(/\b(?:large|combo|family)\b/i.test(a.dishName)) - Number(/\b(?:large|combo|family)\b/i.test(b.dishName)) || a.total - b.total || a.dishId.localeCompare(b.dishId));
  return candidates[0] ?? null;
}

export function clarificationSearch(intent: OriginalIntent): string {
  return intent.id === 2 ? 'Show me available light Jain lunch dishes in Mumbai.' : `Show me available chicken biryani dishes in ${intent.profile.city}.`;
}

export function clarificationAdd(selection: Selection, uniqueName: boolean): string {
  return `Add ${selection.quantity} ${selection.dishName}${uniqueName ? '' : ` from ${selection.restaurantName}`} to my cart.`;
}
