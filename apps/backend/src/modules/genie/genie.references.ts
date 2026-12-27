import type { ConversationContext } from './genie.schemas.js';

type DishReference = ConversationContext['recentDishes'][number];
type Resolution = { kind: 'dish'; dishId: string } | { kind: 'ambiguous' } | { kind: 'none' };

function safeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 120);
  return name || null;
}

function reference(value: unknown, restaurant: unknown): DishReference | null {
  if (!value || typeof value !== 'object' || !restaurant || typeof restaurant !== 'object') return null;
  const dish = value as Record<string, unknown>;
  const place = restaurant as Record<string, unknown>;
  const name = safeName(dish.name);
  const restaurantName = safeName(place.name);
  if (typeof dish.id !== 'string' || !/^D\d{4,}$/.test(dish.id) || typeof dish.restaurantId !== 'string' || dish.restaurantId !== place.id || !/^R\d{3,}$/.test(dish.restaurantId) || !name || !restaurantName) return null;
  return { id: dish.id, name, restaurantId: dish.restaurantId, restaurantName };
}

/** Keep only identifiers and display names returned by authenticated MCP catalogue reads. */
export function rememberToolReferences(context: ConversationContext, tool: string, result: Record<string, unknown>): void {
  const found: DishReference[] = [];
  if (tool === 'search_restaurants' && Array.isArray(result.items)) {
    for (const entry of result.items) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as Record<string, unknown>;
      if (Array.isArray(row.matchingDishes)) for (const item of row.matchingDishes) {
        const dish = reference(item, row.restaurant);
        if (dish) found.push(dish);
      }
    }
  } else if (tool === 'get_menu' && Array.isArray(result.items)) {
    for (const item of result.items) {
      const dish = reference(item, result.restaurant);
      if (dish) found.push(dish);
    }
  }
  if (!found.length) return;
  const unique = new Map<string, DishReference>();
  for (const item of [...found, ...context.recentDishes]) if (!unique.has(item.id)) unique.set(item.id, item);
  context.recentDishes = [...unique.values()].slice(0, 24);
  context.presentedDishIds = context.presentedDishIds.filter((id) => unique.has(id));
}

/** Order is derived from the assistant's actual displayed text, never the tool's result order. */
export function rememberPresentedDishes(context: ConversationContext, answer: string): void {
  const lower = answer.toLocaleLowerCase('en');
  const names = new Map<string, number>();
  for (const item of context.recentDishes) names.set(item.name.toLocaleLowerCase('en'), (names.get(item.name.toLocaleLowerCase('en')) ?? 0) + 1);
  const baseNames = new Map<string, number>();
  for (const item of context.recentDishes) {
    const base = item.name.split('(')[0]!.trim().toLocaleLowerCase('en');
    baseNames.set(base, (baseNames.get(base) ?? 0) + 1);
  }
  const matches = context.recentDishes.flatMap((item) => {
    const full = item.name.toLocaleLowerCase('en');
    const base = item.name.split('(')[0]!.trim().toLocaleLowerCase('en');
    const term = names.get(full) === 1 && lower.includes(full) ? full : base.length >= 4 && baseNames.get(base) === 1 ? base : '';
    if (!term) return [];
    const spans: Array<{ item: DishReference; start: number; end: number }> = [];
    for (let start = lower.indexOf(term); start >= 0; start = lower.indexOf(term, start + 1)) spans.push({ item, start, end: start + term.length });
    return spans;
  });
  const selected: typeof matches = [];
  for (const match of matches.sort((a, b) => (b.end - b.start) - (a.end - a.start))) {
    if (!selected.some((other) => match.start < other.end && match.end > other.start)) selected.push(match);
  }
  const presented = selected.sort((a, b) => a.start - b.start).map((match) => match.item).filter((item, index, items) => items.findIndex((other) => other.id === item.id) === index).slice(0, 12);
  if (!presented.length) return;
  context.presentedDishIds = presented.map((item) => item.id);
  const listLines = answer.split(/\r?\n/).filter((line) => /^\s*(?:[-*•]|\d+[.)])\s+/.test(line));
  context.presentedOrderReliable = presented.length > 1 && presented.every((item) => {
    const full = item.name.toLocaleLowerCase('en');
    const base = item.name.split('(')[0]!.trim().toLocaleLowerCase('en');
    return listLines.filter((line) => line.toLocaleLowerCase('en').includes(full) || (baseNames.get(base) === 1 && line.toLocaleLowerCase('en').includes(base))).length === 1;
  });
}

function words(text: string): string[] {
  return text.toLocaleLowerCase('en').match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Resolve only references grounded in a displayed, MCP-backed recommendation. */
export function resolveDishReference(context: ConversationContext, text: string): Resolution {
  const ordinal = /\b(?:the\s+)?(first|second|third|1st|2nd|3rd)\s+(?:option|one|dish|item)\b/i.exec(text)?.[1]?.toLowerCase();
  if (ordinal) {
    if (!context.presentedOrderReliable) return { kind: 'ambiguous' };
    const index = ordinal.startsWith('first') || ordinal === '1st' ? 0 : ordinal.startsWith('second') || ordinal === '2nd' ? 1 : 2;
    const id = context.presentedDishIds[index];
    return id && context.recentDishes.some((item) => item.id === id) ? { kind: 'dish', dishId: id } : { kind: 'ambiguous' };
  }
  const input = new Set(words(text));
  const presented = context.recentDishes.filter((item) => context.presentedDishIds.includes(item.id));
  let matches = presented.filter((item) => words(item.name).every((word) => input.has(word)));
  if (!matches.length) matches = presented.filter((item) => {
    const base = item.name.split('(')[0] ?? '';
    const tokens = words(base);
    return tokens.length > 0 && tokens.every((word) => input.has(word));
  });
  if (matches.length > 1) {
    const byRestaurant = matches.filter((item) => words(item.restaurantName).every((word) => input.has(word)));
    if (byRestaurant.length) matches = byRestaurant;
  }
  return matches.length === 1 ? { kind: 'dish', dishId: matches[0]!.id } : matches.length > 1 ? { kind: 'ambiguous' } : { kind: 'none' };
}

export function directCartAction(context: ConversationContext, text: string): { kind: 'add' | 'update'; dishId: string; quantity: number } | { kind: 'clarify' } | null {
  if (/^make it (?:two|2)[.!]?$/i.test(text.trim())) return context.lastDishId ? { kind: 'update', dishId: context.lastDishId, quantity: 2 } : { kind: 'clarify' };
  if (!/^add\s+.+[.!]?$/i.test(text.trim())) return null;
  let requested = text.trim().replace(/[.!]$/, '').replace(/^add\s+(?:the\s+)?/i, '').replace(/\s+to\s+(?:(?:my|the)\s+)?cart$/i, '').trim();
  const quantityWord = /^(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+/i.exec(requested)?.[1];
  const quantity = quantityWord ? counts[quantityWord.toLowerCase()] ?? Number(quantityWord) : 1;
  if (quantityWord) requested = requested.slice(quantityWord.length).trim();
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
  const ordinal = /^(?:(?:the\s+)?(?:first|second|third|1st|2nd|3rd)\s+(?:option|one|dish|item))$/i.test(requested);
  const resolved = resolveDishReference(context, text);
  if (resolved.kind === 'ambiguous') return { kind: 'clarify' };
  if (resolved.kind !== 'dish') return null;
  const dish = context.recentDishes.find((item) => item.id === resolved.dishId);
  if (!dish) return null;
  const sameWords = (name: string) => words(requested).sort().join('|') === words(name).sort().join('|');
  if (!ordinal && !sameWords(dish.name) && !sameWords(dish.name.split('(')[0]!)) return null;
  return { kind: 'add', dishId: dish.id, quantity };
}

type CartEntry = { dishId: string; name: string; quantity: number };
type CartEdit = { kind: 'update' | 'remove'; dishId: string; quantity: number } | { kind: 'clarify' };
const counts: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
function count(value: string): number { return counts[value.toLowerCase()] ?? Number(value); }

/** Resolve conversational edits only against the authenticated current cart. */
export function resolveCartEdit(message: string, items: CartEntry[]): CartEdit | null {
  const text = message.trim().toLowerCase();
  const amount = '(zero|one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})';
  const absolute = new RegExp(`\\b(?:make|set|change|update)(?:\\s+(?:it|that|the\\s+quantity|(?:my\\s+|the\\s+)?cart\\s+quantity))?\\s+(?:to\\s+)?${amount}\\b|\\b(?:only\\s+need|need\\s+just|just\\s+need)\\s+${amount}\\b`, 'i').exec(text);
  const increase = new RegExp(`\\b(?:add|increase|raise)(?:\\s+(?:it|that))?\\s+(?:by\\s+)?${amount}\\s+more\\b|\\b(?:increase|raise)\\s+(?:it\\s+)?by\\s+${amount}\\b`, 'i').exec(text);
  const decrease = new RegExp(`\\b(?:reduce|decrease|lower)(?:\\s+(?:it|that))?\\s+(?:by\\s+)?${amount}\\b`, 'i').exec(text)
    ?? new RegExp(`\\b(?:reduce|decrease|lower)\\b.{0,90}?\\bby\\s+${amount}\\b`, 'i').exec(text);
  const remove = /\b(?:remove|delete)\b/.test(text) && /\b(?:item|dish|that|this|it)\b/.test(text);
  if (!absolute && !increase && !decrease && !remove) return null;
  const matches = items.filter((item) => {
    const name = item.name.toLowerCase();
    const base = name.split('(')[0]!.trim();
    return text.includes(name) || (base.length >= 4 && text.includes(base));
  });
  const target = matches.length === 1 ? matches[0] : matches.length === 0 && items.length === 1 ? items[0] : null;
  if (!target) return { kind: 'clarify' };
  if (remove) return { kind: 'remove', dishId: target.dishId, quantity: 0 };
  const requested = absolute ? count(absolute[1] ?? absolute[2]!) : increase ? target.quantity + count(increase[1] ?? increase[2]!) : target.quantity - count(decrease![1]!);
  if (!Number.isInteger(requested) || requested < 0 || requested > 99) return { kind: 'clarify' };
  return { kind: 'update', dishId: target.dishId, quantity: requested };
}

export function isContextualCartEdit(message: string): boolean {
  if (/\b(?:increase|raise|lower|reduce|decrease|change|update|set)\s+(?:my\s+)?(?:budget|delivery\s+time|eta|spice|cuisine)\b/i.test(message)
    && !/\b(?:cart|quantity|portions?|servings?|items?|dishes?)\b/i.test(message)) return false;
  return /\b(?:make|set|change|update|only need|need just|just need|add\s+(?:one|two|three|four|five|\d+)\s+more|increase|raise|reduce|decrease|lower|remove|delete)\b/i.test(message);
}
