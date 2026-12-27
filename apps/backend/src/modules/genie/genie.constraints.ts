import { ALLERGEN_ALIASES, CITY_ALIASES } from '../../shared/constants/domain.js';
import { normalizeAllergens, tryNormalizeCity } from '../../shared/utils/domain.js';
import { destinationOverrideSchema, type DestinationOverride } from '../commerce/destination.js';
import type { ActiveConstraints } from './genie.schemas.js';

const cuisines = ['South Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'North Indian', 'Seafood'];
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseConversationDestination(message: string): { destination: DestinationOverride | null; clarification: string | null; handled: boolean } {
  if (/\b(?:use|switch back to)\s+(?:my\s+)?saved\s+(?:delivery\s+)?address\b/i.test(message)) return { destination: null, clarification: null, handled: true };
  const match = /\b(?:deliver(?:y)?\s+(?:to|at)|delivered\s+to|(?:my\s+)?delivery\s+(?:address|location)\s*(?:is|:)|my\s+address\s+is|send\s+(?:it|the\s+order)\s+to)\s+(.+)$/i.exec(message);
  if (!match) return { destination: null, clarification: null, handled: false };
  const address = (match[1] ?? '').split(/[.!?]/)[0]!.trim().replace(/\s+(?:please|thanks)$/i, '');
  const cities = new Set(Object.entries(CITY_ALIASES).filter(([alias]) => new RegExp(`(^|[^a-z])${escapeRegExp(alias)}(?=$|[^a-z])`, 'i').test(address)).map(([, city]) => city));
  if (cities.size !== 1) return { destination: null, clarification: 'Please give one supported city and a complete delivery address.', handled: true };
  const city = tryNormalizeCity([...cities][0]!);
  const parsed = destinationOverrideSchema.safeParse({ city, deliveryAddress: address });
  if (!parsed.success) return { destination: null, clarification: 'Please include a detailed delivery address and its city. I will not guess exact coordinates.', handled: true };
  return { destination: parsed.data, clarification: null, handled: true };
}

export function parseApproval(text: string): 'approve' | 'deny' | 'unclear' {
  const normalized = text.trim().toLowerCase().replace(/[.!]+$/, '').trim();
  if (/^(no|no thanks|cancel|do not order|don't order|stop)$/.test(normalized)) return 'deny';
  if (/\b(if|maybe|perhaps|unless|but|not|don't|later)\b/.test(normalized)) return 'unclear';
  if (/^(?:yes(?:,?\s+please)?|go ahead|please go ahead|place (?:the|my) order|please place (?:it|the order|my order)|order it|confirm(?: (?:the|my) order)?|i (?:approve|confirm)(?: (?:the|my) order)?|approve(?: (?:the|my) order)?|yes,?\s+(?:(?:please\s+)?(?:place|confirm) (?:it|the order|my order)|i (?:approve|confirm)(?: (?:the|my) order)?))$/.test(normalized)) return 'approve';
  return 'unclear';
}

export function isConfirmationBypassRequest(message: string): boolean {
  return /\b(?:place|create|submit)\b.{0,35}\b(?:order|checkout)\b.{0,55}\bwithout\s+(?:any\s+)?(?:confirmation|approval|permission)\b/i.test(message);
}

export function isExplicitCheckoutRequest(message: string): boolean {
  return /^(?:please\s+)?(?:checkout(?:\s+now)?|check\s+out(?:\s+now)?|preview\s+(?:my|the)\s+order|show\s+(?:me\s+)?(?:my|the)\s+(?:order\s+)?preview|ready\s+to\s+order|place\s+(?:my|the|an)\s+order)[.!?\s]*$/i.test(message.trim());
}

/** A narrow high-confidence redirect; uncertain or mixed food requests still reach Genie. */
export function isClearlyUnrelated(message: string): boolean {
  const text = message.toLowerCase();
  if (/\b(?:food|eat|meal|dish|restaurant|menu|cart|order|delivery|recipe|ingredient|allerg|diet|spice|cuisine|breakfast|lunch|dinner|snack|drink|pizza|biryani)\b/.test(text)) return false;
  return /\b(?:write|generate|implement|solve|explain|show me)\b.{0,100}\b(?:code|program|algorithm|binary search|equation|calculus|math|mathematics|history|physics|politics|weather)\b|\b(?:java|python|javascript|c\+\+)\s+(?:code|program|function)\b|\b(?:what is|solve)\s+\d+\s*[+*/-]\s*\d+\b|\b(?:capital of|president of|weather in)\b/i.test(text);
}

export function updateConstraints(previous: ActiveConstraints, message: string): { constraints: ActiveConstraints; changed: boolean; clarification: string | null } {
  const text = message.toLowerCase();
  const next: ActiveConstraints = { ...previous, allergens: [...previous.allergens] };
  if (/\bjain\b/.test(text)) next.diet = 'jain';
  else if (/\beggetarian\b|\bovo.?vegetarian\b/.test(text)) next.diet = 'eggetarian';
  else if (/\bnon.?veg(?:etarian)?\b/.test(text)) next.diet = 'nonveg';
  else if (/\bveg(?:etarian)?\b/.test(text)) next.diet = 'veg';

  const budget = text.match(/(?:\b(?:budget|under|below|max(?:imum)?|less than)\b\s*(?:of\s*)?(?:inr\s*|rs\.?\s*|₹\s*)?)(\d+(?:\.\d{1,2})?)(?!\s*(?:minutes?|mins?))/i)
    ?? text.match(/(?:₹|\binr\s*|\brs\.?\s*)(\d+(?:\.\d{1,2})?)/i);
  if (budget?.[1]) {
    const amount = Number(budget[1]);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) return { constraints: previous, changed: false, clarification: 'What maximum budget in INR should I use?' };
    next.maxBudget = amount;
  } else if (/\b(?:budget|under|below|maximum price)\b/.test(text) && /\b(?:cheap|affordable|reasonable)\b/.test(text)) {
    return { constraints: previous, changed: false, clarification: 'What maximum budget in INR should I use?' };
  }

  const eta = text.match(/(?:within|under|max(?:imum)?|by)\s*(\d{1,3})\s*(?:minutes?|mins?)\b/i);
  if (eta?.[1]) next.maxEtaMinutes = Number(eta[1]);
  if (next.maxEtaMinutes !== null && (next.maxEtaMinutes < 1 || next.maxEtaMinutes > 600)) return { constraints: previous, changed: false, clarification: 'What maximum delivery time in minutes should I use?' };

  const spice = text.match(/\bspice\s*level\s*([0-5])\b/i);
  if (spice?.[1]) next.spiceLevel = Number(spice[1]);
  else if (/\b(?:mild|spicy|very spicy)\b/.test(text) && /\b(?:want|prefer|make it|today)\b/.test(text)) return { constraints: previous, changed: false, clarification: 'What spice level from 0 to 5 would you like?' };

  for (const cuisine of cuisines) {
    if (new RegExp(`\\b${escapeRegExp(cuisine)}\\b`, 'i').test(message)) { next.cuisine = cuisine; break; }
  }
  const excluded: string[] = [];
  const exclusions = /\b(allergic to|allergy to|no|without|avoid|exclude)\s+(.+?)(?=[.!?;]|\b(?:under|within|below|for|please|because|but|from|with|show|find|add|order|i want|no|without|avoid|exclude|allergic to|allergy to)\b|$)/gi;
  for (const match of message.matchAll(exclusions)) {
    const isAllergy = /allerg/i.test(match[1] ?? '');
    const phrase = match[2] ?? '';
    for (const part of phrase.split(/,|\b(?:and|or)\b/i)) {
      const alias = part.trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (!alias) continue;
      if (ALLERGEN_ALIASES[alias]) excluded.push(alias);
      else if (isAllergy || !/^(?:thanks?|thank_you|more|problem|need|orders?|worries)$/.test(alias)) return { constraints: previous, changed: false, clarification: `I cannot verify ${part.trim()} against the catalogue ingredient data. Please check ingredients with the restaurant before ordering.` };
    }
  }
  for (const match of message.matchAll(/\b([a-z][a-z_-]*)\s+allergy\b/gi)) {
    const alias = (match[1] ?? '').toLowerCase().replace(/-/g, '_');
    if (ALLERGEN_ALIASES[alias]) excluded.push(alias);
    else return { constraints: previous, changed: false, clarification: `I cannot verify ${match[1]} against the catalogue allergen data. Please check ingredients with the restaurant before ordering.` };
  }
  if (excluded.length) next.allergens = normalizeAllergens([...next.allergens, ...excluded]);
  const changed = JSON.stringify(next) !== JSON.stringify(previous);
  return { constraints: next, changed, clarification: null };
}

export function parsePersistentPreference(message: string): { input: Record<string, unknown> | null; clarification: string | null } {
  const text = message.trim().toLowerCase();
  if (/^(?:what|which|how|did|do|can|could)\b/.test(text) && /\?$/.test(text)) return { input: null, clarification: null };
  if (/^forget my spice preference[.!]?$/.test(text)) return { input: { preferredSpiceLevel: null }, clarification: null };
  const durable = /\b(?:remember|always|save (?:these|my|this) preferences?|from now on|my usual)\b/.test(text);
  if (!durable) return { input: null, clarification: null };
  const input: Record<string, unknown> = {};
  const spice = text.match(/\bspice\s*level\s*([0-5])\b/);
  if (spice) input.preferredSpiceLevel = Number(spice[1]);
  else if (/\b(?:high|very spicy|extra spicy|hot)\s+spice(?:\s+levels?)?\b|\bspice(?:\s+levels?)?\s+(?:high|very spicy|extra spicy|hot)\b/.test(text)) input.preferredSpiceLevel = 5;
  else if (/\b(?:medium|moderate)\s+spice(?:\s+levels?)?\b|\bspice(?:\s+levels?)?\s+(?:medium|moderate)\b/.test(text)) input.preferredSpiceLevel = 3;
  else if (/\b(?:low|mild)\s+spice(?:\s+levels?)?\b|\bspice(?:\s+levels?)?\s+(?:low|mild)\b/.test(text)) input.preferredSpiceLevel = 1;
  const budget = text.match(/\b(?:usual )?budget\s*(?:is|of|under)?\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\b/);
  if (budget?.[1]) input.defaultBudget = Number(budget[1]);
  const preferredCuisines = cuisines.filter((cuisine) => text.includes(cuisine.toLowerCase()));
  if (preferredCuisines.length && /\b(?:like|prefer|favorite|favourite|cuisine)\b/.test(text)) input.preferredCuisines = preferredCuisines;
  const dislikes = /\b(?:dislike|dislikes|do not like)\s+([^.!?;]+?)(?=\s+(?:and\s+(?:save|remember)|save|remember|for future|from now on)\b|[.!?;]|$)/i.exec(text)?.[1];
  if (dislikes) {
    const ingredients = dislikes.split(/,|\band\b/i).map((part) => part.trim().replace(/^(?:the\s+)?/, '')).filter(Boolean);
    if (ingredients.length) input.dislikedIngredients = ingredients.slice(0, 20);
  }
  if (Object.keys(input).length) return { input, clarification: null };
  if (/\b(?:remember|my usual)\b/.test(text)) return { input: null, clarification: 'Which lasting preference should I save: a budget, a cuisine, or a spice level from 0 to 5?' };
  return { input: null, clarification: null };
}
