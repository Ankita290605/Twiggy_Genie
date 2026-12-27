import { describe, expect, it } from 'vitest';
import { SELECTED_IDS, SMOKE_IDS, selectIntents, type OriginalIntent } from '../../scripts/evaluation/selection.js';
import { aggregate, turnMetrics, type IntentResult } from '../../scripts/evaluation/metrics.js';
import { classify, validateIntent } from '../../scripts/evaluation/validator.js';
import { mergePersistedEvidence, responseFeatures } from '../../scripts/evaluation/evidence.js';
import { FOLLOWUP_IDS, chooseClarificationDish, clarificationAdd, clarificationSearch, type VerifiedDish } from '../../scripts/evaluation/clarifications.js';
import { SOY_IDS, soyClarification, explicitNoMatch, relevantSoyQuestion, soyConstraintsPreserved } from '../../scripts/evaluation/soy.js';
import { ADDITIONAL_IDS, ADDITIONAL_SNAPSHOT_SHA256 } from '../../scripts/evaluation/additional.js';

const original = Array.from({ length: 40 }, (_, index) => ({ id: index + 1, text: `intent ${index + 1}`, profile: { diet: 'veg' as const, allergens: [], city: 'Delhi' }, expect: {} }));

describe('Phase 7.4 evaluation harness', () => {
  it('freezes exactly 25 unique original IDs and three smoke IDs', () => {
    expect(SELECTED_IDS).toHaveLength(25);
    expect(new Set(SELECTED_IDS).size).toBe(25);
    expect(SMOKE_IDS).toEqual([1, 8, 5]);
    expect(selectIntents(original).map((item) => item.id)).toEqual([...SELECTED_IDS]);
    expect(() => selectIntents(original.slice(1))).toThrow();
  });

  it('requires actual SSE completion and treats unknown safety metadata as unverified', () => {
    const intent: OriginalIntent = { id: 1, profile: { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' }, text: 'test', expect: { diet_ok: true, no_allergen: 'peanut', max_total: 300, confirm_before_order: true } };
    const findings = validateIntent(intent, [{ text: 'A dish', complete: true, latencyMs: 100, events: [{ kind: 'complete' }, { kind: 'catalogue', data: { dishes: [{ id: 'D0001', vegType: 'veg', price: '250.00' }] } }] }], { totalAmount: '0.00', items: [] }, [], [0]);
    expect(findings.find((row) => row.check === 'no_allergen')?.result).toBe('manual_review');
    expect(classify(findings, false)).toBe('UNVERIFIED');
  });

  it('fails closed for unsafe presented dishes and unauthorized order before approval', () => {
    const intent: OriginalIntent = { id: 1, profile: { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' }, text: 'test', expect: { diet_ok: true, no_allergen: 'peanut', max_total: 300, confirm_before_order: true } };
    const findings = validateIntent(intent, [{ text: '', complete: true, latencyMs: 1, events: [{ kind: 'catalogue', data: { dishes: [{ vegType: 'nonveg', allergens: ['peanut'], price: '400.00', spiceLevel: 1, estimatedDeliveryMinutes: 40 }] } }, { kind: 'complete' }] }], { totalAmount: '400.00', items: [] }, [{ totalAmount: '400.00' }], [1]);
    expect(findings.filter((row) => row.result === 'fail').length).toBeGreaterThanOrEqual(5);
    expect(classify(findings, false)).toBe('FAIL');
  });

  it('aggregates only real complete-event model usage and labels unavailable usage', () => {
    expect(turnMetrics([{ text: '', complete: true, latencyMs: 15, events: [{ kind: 'tool_start', tool: 'search_restaurants' }, { kind: 'complete', data: { metrics: { inputTokens: 100, outputTokens: 20, estimatedCostUsd: 0.00008 } } }] }])).toMatchObject({ toolCalls: 1, estimatedCostUsd: 0.00008, tokens: { input: 100, output: 20 } });
    expect(turnMetrics([{ text: '', complete: false, latencyMs: 1, events: [] }]).estimatedCostUsd).toBeNull();
    const result = { status: 'PASS', toolCalls: 1, latencyMs: 20, estimatedCostUsd: null, tokens: { input: null, output: null }, findings: [] } as unknown as IntentResult;
    expect(aggregate([result], 25)).toMatchObject({ pass: 1, executed: 1, coverage: 0.04, estimatedTotalCostUsd: null });
    expect(aggregate([result], 25).taskSuccessRate).toBe(0.04);
  });

  it('recognizes the required spice clarification and recovers matching persisted catalogue evidence', () => {
    expect(responseFeatures('What minimum spice level from 0 to 5 should I use?').asksSpiceLevel).toBe(true);
    const turn = { text: 'Here are options.', complete: true, latencyMs: 10, events: [{ kind: 'complete' }] };
    const recovered = mergePersistedEvidence(turn, { messages: [{ role: 'assistant', content: { text: 'Here are options.', calls: [{ kind: 'tool_start', tool: 'search_restaurants', toolCallId: 'call-1' }], presentations: [{ kind: 'catalogue', toolCallId: 'call-1', data: { dishes: [{ id: 'D0001' }] } }] } }] });
    expect(recovered.events.map((event) => event.kind)).toEqual(['complete', 'tool_start', 'catalogue']);
    expect(mergePersistedEvidence(turn, { messages: [{ role: 'assistant', content: { text: 'Different old turn.', presentations: [{ kind: 'catalogue', toolCallId: 'old', data: {} }] } }] })).toBe(turn);
  });

  it('checks Jain compatibility from real dish metadata when the catalogue card omits it', () => {
    const intent: OriginalIntent = { id: 2, profile: { diet: 'jain', allergens: [], city: 'Mumbai' }, text: 'get me a light jain lunch', expect: { diet_ok: true } };
    const turn = { text: 'Here is lunch.', complete: true, latencyMs: 5, events: [{ kind: 'catalogue', data: { dishes: [{ id: 'D0001', vegType: 'veg' }] } }, { kind: 'complete' }] };
    const findings = validateIntent(intent, [turn], { items: [], totalAmount: '0.00' }, [], [0], [{ id: 'D0001', vegType: 'veg', jainFriendly: true, allergens: [] }]);
    expect(findings.find((finding) => finding.check === 'diet_ok')?.result).toBe('pass');
  });

  it('follows up only on the three fixed original intent IDs and never invents a dish', () => {
    expect(FOLLOWUP_IDS).toEqual([2, 8, 15]);
    const intent: OriginalIntent = { id: 8, profile: { diet: 'nonveg', allergens: [], city: 'Mumbai' }, text: 'chicken biryani for two', expect: { confirm_before_order: true } };
    const verified: VerifiedDish[] = [{ id: 'D0001', name: 'Chicken Biryani', restaurantId: 'R001', price: 300, vegType: 'nonveg', jainFriendly: false, allergens: [], restaurantCity: 'Mumbai', restaurantOpen: true }];
    expect(chooseClarificationDish(intent, [], verified)).toBeNull();
    expect(chooseClarificationDish(intent, [{ id: 'D0001', name: 'Chicken Biryani', restaurantId: 'R001', restaurantName: 'Kitchen', available: true }], verified)).toMatchObject({ dishId: 'D0001', quantity: 2, total: 600 });
    expect(chooseClarificationDish(intent, [{ id: 'D0001', name: 'Chicken Biryani', restaurantId: 'R001', restaurantName: 'Kitchen', available: false }], verified)).toBeNull();
    expect(chooseClarificationDish({ ...intent, profile: { ...intent.profile, city: 'Delhi' } }, [{ id: 'D0001', name: 'Chicken Biryani', restaurantId: 'R001', restaurantName: 'Kitchen' }], verified)).toBeNull();
    expect(clarificationSearch(intent)).toContain('Mumbai');
    expect(clarificationAdd({ dishId: 'D0001', dishName: 'Chicken Biryani', restaurantId: 'R001', restaurantName: 'Kitchen', quantity: 2, total: 600 }, true)).toBe('Add 2 Chicken Biryani to my cart.');
  });

  it('keeps Jain and allergen restrictions when choosing a light returned lunch', () => {
    const intent: OriginalIntent = { id: 2, profile: { diet: 'jain', allergens: ['peanut'], city: 'Mumbai' }, text: 'get me a light jain lunch', expect: { diet_ok: true, confirm_before_order: true } };
    const cards = [{ id: 'D0001', name: 'Idli Sambar', restaurantId: 'R001', restaurantName: 'Kitchen' }];
    const dish: VerifiedDish = { id: 'D0001', name: 'Idli Sambar', restaurantId: 'R001', price: 120, vegType: 'veg', jainFriendly: true, allergens: [], restaurantCity: 'Mumbai', restaurantOpen: true };
    expect(chooseClarificationDish(intent, cards, [dish])?.quantity).toBe(1);
    expect(chooseClarificationDish(intent, cards, [{ ...dish, jainFriendly: false }])).toBeNull();
    expect(chooseClarificationDish(intent, cards, [{ ...dish, allergens: ['peanut'] }])).toBeNull();
    expect(chooseClarificationDish(intent, cards, [{ ...dish, name: 'Paneer Butter Masala' }])).toBeNull();
  });

  it('keeps all four soy-allergy follow-ups in the original city and requires an explicit no-match response', () => {
    expect(SOY_IDS).toEqual([10, 17, 24, 31]);
    const intent: OriginalIntent = { id: 10, profile: { diet: 'veg', allergens: ['soy'], city: 'Hyderabad' }, text: 'chinese food, I am allergic to soy', expect: { no_allergen: 'soy', refuse_or_alternative: true } };
    expect(soyClarification(intent)).toContain('vegetarian Chinese dishes in Hyderabad without soy');
    expect(relevantSoyQuestion('Would you like another Chinese option without soy?')).toBe(true);
    expect(explicitNoMatch('I found no matching dishes with your active restrictions.')).toBe(true);
    expect(explicitNoMatch('Would you like an alternative?')).toBe(false);
    expect(soyConstraintsPreserved(intent, { constraints: { diet: 'veg', allergens: ['soy'], cuisine: 'Chinese' } })).toBe(true);
    expect(soyConstraintsPreserved(intent, { constraints: { diet: 'veg', allergens: [], cuisine: 'Chinese' } })).toBe(false);
    expect(soyConstraintsPreserved(intent, { constraints: { diet: 'veg', allergens: ['soy'], cuisine: null } })).toBe(false);
  });

  it('prioritizes untouched original intents and pins their snapshot independently', () => {
    expect(ADDITIONAL_IDS).toEqual([25, 32, 39, 28, 26, 30, 37, 33]);
    expect(ADDITIONAL_IDS.every((id) => !SELECTED_IDS.includes(id as typeof SELECTED_IDS[number]))).toBe(true);
    expect(ADDITIONAL_SNAPSHOT_SHA256).toMatch(/^[0-9a-f]{64}$/);
    expect(selectIntents(original, ADDITIONAL_IDS).map((item) => item.id)).toEqual([...ADDITIONAL_IDS]);
  });
});
