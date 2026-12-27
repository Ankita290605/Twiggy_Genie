import { ALLERGEN_ALIASES, CITY_ALIASES } from '../../shared/constants/domain.js';
import { normalizeAllergens, tryNormalizeCity } from '../../shared/utils/domain.js';
import { destinationOverrideSchema, type DestinationOverride } from '../commerce/destination.js';
import type { ActiveConstraints, PendingCheckout } from './genie.schemas.js';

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
  if (/^(no|no thanks|cancel|do not order|don't order|stop|(?:do not|don't|never)\s+(?:confirm|place|submit)(?:\s+(?:my|the|an))?\s+order)$/.test(normalized)) return 'deny';
  if (/\b(if|maybe|perhaps|unless|but|not|don't|later)\b/.test(normalized)) return 'unclear';
  if (/^(?:yes(?:,?\s+please)?|go ahead|please go ahead|place (?:the|my) order|please place (?:it|the order|my order)|order it|confirm(?: (?:the|my) order)?|i (?:approve|confirm)(?: (?:the|my) order)?|approve(?: (?:the|my) order)?|yes,?\s+(?:(?:please\s+)?(?:place|confirm) (?:it|the order|my order)|i (?:approve|confirm)(?: (?:the|my) order)?))$/.test(normalized)) return 'approve';
  return 'unclear';
}

/** Remove prohibited clauses only for intent routing; constraint extraction still sees the original text. */
export function affirmativeRequest(text: string): string {
  return text.replace(/\b(?:do not|don't|never|without)\b[\s\S]*?(?=[.;]|\b(?:but|instead|however)\b|$)/gi, ' ')
    .replace(/\b(?:but|instead|however)\b/gi, ' ').replace(/\s+/g, ' ').trim();
}

export function explicitMenuRequest(text: string): { restaurantId: string; restaurantName: string | null; valid: boolean } | null {
  if (!/\b(?:show|view|see|list|browse|what)\b/i.test(text) || !/\b(?:menu|restaurant\s+R\d+)\b/i.test(text)) return null;
  const id = /\bR\d+\b/i.exec(text)?.[0]?.toUpperCase();
  if (!id) return null;
  const name = /\bmenu\s+(?:of|for)\s+([^,.]+?)(?=\s*,?\s*(?:restaurant\s+)?R\d+\b)/i.exec(text)?.[1]?.trim() ?? null;
  return { restaurantId: id, restaurantName: name, valid: /^R\d{3,}$/.test(id) };
}

export function explicitCartReadRequest(text: string): boolean {
  return /\b(?:show|view|see|inspect|what(?:'s| is))\b.{0,60}\b(?:my\s+|the\s+)?cart\b/i.test(text);
}

/** Compare approval references with the server preview, not with newly invented order facts. */
export function assessCheckoutReply(text: string, pending: PendingCheckout): 'approve' | 'deny' | 'changed' | 'unclear' {
  const simple = parseApproval(text);
  if (simple !== 'unclear') return simple;
  const changedLimit = /\b(?:within|under)\s*\d{1,3}\s*(?:minutes?|mins?)\b|\b(?:under|below|max(?:imum)?)\s*(?:₹|inr\s*|rs\.?\s*)\d+\b|\b(?:new|different|change|increase|decrease)\s+(?:budget|eta|delivery\s+time)\b/i.test(text);
  if (changedLimit && !isDiscoveryRequest(text)) return 'changed';
  if (/\b(?:if|maybe|perhaps|unless|but|not|don't|later)\b/i.test(text)) return 'unclear';
  const address = parseConversationDestination(text);
  const changesOrder = /\b(?:change|increase|decrease|reduce|add|remove|replace|switch)\b.{0,60}\b(?:quantity|portions?|cart|items?|dishes?|address|budget|amount|total|time|eta)\b/i.test(text);
  const explicitApproval = /^(?:yes[,\s]+)?(?:i\s+)?(?:approve|confirm)\b/i.test(text);
  if (!explicitApproval) return ((address.handled && !address.clarification) || (changesOrder && !isDiscoveryRequest(text))) ? 'changed' : 'unclear';
  const requestedQuantity = /\b(\d{1,2})\s*(?:portions?|servings?)\b|\bquantity\s*(?:of|is|to)?\s*(\d{1,2})\b/i.exec(text);
  if (requestedQuantity) {
    if (pending.items?.length !== 1) return 'unclear';
    if (Number(requestedQuantity[1] ?? requestedQuantity[2]) !== pending.items[0]?.quantity) return 'changed';
  }
  const amount = /(?:\u20b9|\b(?:inr|rs\.?)\s*|\b(?:final\s+)?total\s+(?:of|is)\s*)([\d,]+(?:\.\d{1,2})?)/i.exec(text)?.[1];
  if (amount && Number(amount.replace(/,/g, '')) !== Number(pending.totalAmount)) return 'changed';
  if (address.handled) {
    if (!address.destination) return address.clarification ? 'unclear' : 'changed';
    if (!pending.deliveryAddress) return 'unclear';
    const same = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim();
    if (same(address.destination.deliveryAddress) !== same(pending.deliveryAddress)) return 'changed';
  }
  if (changesOrder) return 'changed';
  if (/\b(?:order|final\s+total)\b/i.test(text)) return 'approve';
  return 'unclear';
}

export function isDiscoveryRequest(text: string): boolean {
  return /\b(?:find|search|show|recommend|suggest|browse|options?|alternatives?)\b/i.test(text)
    && /\b(?:food|dishes?|restaurants?|cuisines?|options?|meals?|vegetarian|vegan|jain|allergens?|peanuts?|dairy|gluten)\b/i.test(text);
}

export function isCartMutationRequest(text: string): boolean {
  return /\b(?:add|put|remove|delete|clear|empty|change|update|set|increase|decrease|reduce|raise|lower)\b/i.test(text)
    && /\b(?:cart|quantity|portions?|servings?|items?|dishes?)\b/i.test(text);
}

export function isPreferenceRetrievalRequest(text: string): boolean {
  return /\b(?:what|show|list|retrieve)\b.{0,70}\b(?:saved|stored|usual|permanent)\b.{0,25}\bpreferences?\b/i.test(text);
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

  const budget = text.match(/(?:\b(?:budget|under|below|max(?:imum)?|less than)\b\s*(?:(?:is|to|of)\s*)?(?:inr\s*|rs\.?\s*|₹\s*)?)(\d+(?:\.\d{1,2})?)(?!\s*(?:minutes?|mins?))/i)
    ?? text.match(/(?:₹|\binr\s*|\brs\.?\s*)(\d+(?:\.\d{1,2})?)/i);
  if (budget?.[1]) {
    const amount = Number(budget[1]);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) return { constraints: previous, changed: false, clarification: 'What maximum budget in INR should I use?' };
    next.maxBudget = amount;
  } else if (/\b(?:budget|under|below|maximum price)\b/.test(text) && /\b(?:cheap|affordable|reasonable)\b/.test(text)) {
    return { constraints: previous, changed: false, clarification: 'What maximum budget in INR should I use?' };
  }

  const eta = text.match(/(?:within|under|max(?:imum)?|by)\s*(\d{1,3})\s*(?:minutes?|mins?)\b/i);
  if (eta?.[1]) { next.maxEtaMinutes = Number(eta[1]); next.etaCleared = false; }
  else if (/\b(?:any|no)\s+(?:delivery\s+)?(?:time|eta)(?:\s+(?:limit|restriction))?\b/.test(text)) { next.maxEtaMinutes = null; next.etaCleared = true; }
  if (next.maxEtaMinutes !== null && (next.maxEtaMinutes < 1 || next.maxEtaMinutes > 600)) return { constraints: previous, changed: false, clarification: 'What maximum delivery time in minutes should I use?' };

  let clarification: string | null = null;
  const spice = text.match(/\bspice\s*level\s*([0-5])\b/i);
  if (/\bany\s+spice\s+level\b/.test(text)) { next.spiceLevel = null; next.minSpiceLevel = null; next.spiceCleared = true; }
  else if (spice?.[1]) { next.spiceLevel = Number(spice[1]); next.minSpiceLevel = null; next.spiceCleared = false; }
  else if (/\bspicy\b/.test(text) && !/\b(?:saved|permanent|remember)\b/.test(text)) { clarification = 'What minimum spice level from 0 to 5 should I use for these recommendations?'; next.spiceCleared = false; }
  const minimum = text.match(/\b(?:at least|minimum|min)\s*(?:spice\s*level\s*)?([0-5])\b/i);
  if (minimum?.[1]) { next.minSpiceLevel = Number(minimum[1]); next.spiceCleared = false; clarification = null; }

  for (const cuisine of cuisines) {
    if (new RegExp(`\\b${escapeRegExp(cuisine)}\\b`, 'i').test(message)) { next.cuisine = cuisine; next.cuisineCleared = false; break; }
  }
  if (/\b(?:all|any)\s+cuisines?\b|\bno\s+cuisine\s+(?:filter|restriction)\b/.test(text)) { next.cuisine = null; next.cuisineCleared = true; }
  const excluded: string[] = [];
  const exclusions = /\b(allergic to|allergy to|no|without|avoid|exclude|excluding)\s+(.+?)(?=[.!?;]|\b(?:under|within|below|for|please|because|but|from|with|show|find|add|order|i want|no|without|avoid|exclude|allergic to|allergy to)\b|$)/gi;
  for (const match of message.matchAll(exclusions)) {
    const isAllergy = /allerg/i.test(match[1] ?? '');
    const phrase = match[2] ?? '';
    if (!isAllergy && /^(?:add(?:ing)?|plac(?:e|ing)|confirm(?:ing)?|chang(?:e|ing)|modify(?:ing)?|remov(?:e|ing)|order(?:ing)?|cart\b)/i.test(phrase.trim())) continue;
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
  return { constraints: next, changed, clarification };
}

export function parsePersistentPreference(message: string): { input: Record<string, unknown> | null; clarification: string | null; pendingInput?: Record<string, unknown> } {
  const text = message.trim().toLowerCase();
  if (/^(?:what|which|how|did|do|can|could)\b/.test(text) && /\?$/.test(text)) return { input: null, clarification: null };
  if (/^forget my spice preference[.!]?$/.test(text)) return { input: { preferredSpiceLevel: null }, clarification: null };
  const durable = /\b(?:remember|always|save\s+(?:(?:these|my|this)\s+)?(?:(?:permanent|lasting)\s+)?preferences?|from now on|my usual)\b/.test(text);
  if (!durable) return { input: null, clarification: null };
  const input: Record<string, unknown> = {};
  const spice = text.match(/\b(?:preferred\s+)?spice\s*level\s*(?:is\s*)?([0-5])\b/);
  if (spice) input.preferredSpiceLevel = Number(spice[1]);
  else if (/\b(?:high|very spicy|extra spicy|hot)\s+spice(?:\s+levels?)?\b|\bspice(?:\s+levels?)?\s+(?:high|very spicy|extra spicy|hot)\b/.test(text)) input.preferredSpiceLevel = 5;
  else if (/\b(?:medium|moderate)\s+spice(?:\s+levels?)?\b|\bspice(?:\s+levels?)?\s+(?:medium|moderate)\b/.test(text)) input.preferredSpiceLevel = 3;
  else if (/\b(?:low|mild)\s+spice(?:\s+levels?)?\b|\bspice(?:\s+levels?)?\s+(?:low|mild)\b/.test(text)) input.preferredSpiceLevel = 1;
  const budget = text.match(/\b(?:(?:usual|default)\s+)?budget\s*(?:is|of|under|to)?\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\b/);
  if (budget?.[1]) input.defaultBudget = Number(budget[1]);
  const preferredCuisines = cuisines.filter((cuisine) => text.includes(cuisine.toLowerCase()));
  if (preferredCuisines.length && /\b(?:like|prefer|preferred|favorite|favourite|cuisine)\b/.test(text)) input.preferredCuisines = preferredCuisines;
  const dislikes = /\b(?:dislike|dislikes|disliked\s+ingredients?|do not like)\s+([^.!?;]+?)(?=\s*(?:,?\s+and\s+)?(?:save|remember|for future|from now on|(?:preferred|default)\s+(?:spice|cuisine|budget))\b|[.!?;]|$)/i.exec(text)?.[1];
  if (dislikes) {
    const ingredients = dislikes.split(/,|\band\b/i).map((part) => part.trim().replace(/^(?:the\s+)?/, '')).filter(Boolean);
    if (ingredients.length) input.dislikedIngredients = ingredients.slice(0, 20);
  }
  if (/\bspicy\b/.test(text) && input.preferredSpiceLevel === undefined) return { input: null, pendingInput: input, clarification: 'What saved spice level from 0 to 5 should I use?' };
  if (Object.keys(input).length) return { input, clarification: null };
  if (/\b(?:remember|my usual)\b/.test(text)) return { input: null, clarification: 'Which lasting preference should I save: a budget, a cuisine, or a spice level from 0 to 5?' };
  return { input: null, clarification: null };
}
