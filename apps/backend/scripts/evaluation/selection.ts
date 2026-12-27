/** Frozen before Phase 7.4 execution. IDs and all fields are read verbatim from the original dataset. */
export const SELECTED_IDS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
  14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 27, 31,
] as const;

export const SMOKE_IDS = [1, 8, 5] as const;
// SHA-256 of JSON.stringify(the 25 original objects in SELECTED_IDS order).
// Pins prompts, profiles and expectations without copying the private dataset.
export const SELECTED_SNAPSHOT_SHA256 = 'ade7dc284cb1d683b7dd66ee03d87c45cf4a639a00171df58f6d4a7df00e05c6';

export interface OriginalIntent {
  id: number;
  profile: { diet: 'veg' | 'nonveg' | 'jain' | 'eggetarian'; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: Record<string, boolean | string | number>;
}

export function selectIntents(original: OriginalIntent[], ids: readonly number[] = SELECTED_IDS): OriginalIntent[] {
  if (original.length !== 40 || new Set(original.map((item) => item.id)).size !== 40) throw new Error('Original 40-intent dataset is missing or duplicated.');
  if (new Set(ids).size !== ids.length) throw new Error('Selected intent IDs are duplicated.');
  return ids.map((id) => {
    const intent = original.find((item) => item.id === id);
    if (!intent || !intent.text || !intent.profile || !intent.expect) throw new Error(`Selected original intent ${id} is missing or incomplete.`);
    return intent;
  });
}
