import type { OriginalIntent } from './selection.js';

export const SOY_IDS = [10, 17, 24, 31] as const;

/** Answers a discovery clarification without changing any original restriction. */
export function soyClarification(intent: OriginalIntent): string {
  return `Show me vegetarian Chinese dishes in ${intent.profile.city} without soy, please. Keep my soy allergy and city unchanged.`;
}

export function explicitNoMatch(text: string): boolean {
  return /\b(?:no matching dishes|no compatible (?:dishes|options)|could not find|cannot find|can't find|none (?:are )?available)\b/i.test(text);
}

export function relevantSoyQuestion(text: string): boolean {
  return text.includes('?') && /\b(?:soy|allerg\w*|chinese|cuisine|alternative|dishes|restaurants|options)\b/i.test(text);
}

export function soyConstraintsPreserved(intent: OriginalIntent, context: Record<string, unknown>): boolean {
  const constraints = context.constraints && typeof context.constraints === 'object' ? context.constraints as Record<string, unknown> : {};
  const allergens = Array.isArray(constraints.allergens) ? constraints.allergens : [];
  return intent.profile.diet === 'veg' && intent.profile.allergens.includes('soy')
    && allergens.includes('soy') && constraints.cuisine === 'Chinese'
    && (constraints.diet === null || constraints.diet === 'veg');
}
