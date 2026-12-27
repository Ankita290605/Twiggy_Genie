import { describe, expect, it, vi } from 'vitest';
import { initialConversationContext, conversationContextSchema } from '../../src/modules/genie/genie.schemas.js';
import { directCartAction, rememberPresentedDishes, rememberToolReferences, resolveCartEdit, resolveDishReference } from '../../src/modules/genie/genie.references.js';
import { buildGenieSystemPrompt } from '../../src/modules/genie/genie.system-prompt.js';
import { GenieToolGuard } from '../../src/modules/genie/genie.tools.js';
import type { GenieMcpSession } from '../../src/modules/genie/genie.mcp-client.js';

const restaurant = { id: 'R109', name: 'Urban Junction 109' };
const regular = { id: 'D2724', restaurantId: 'R109', name: 'Pav Bhaji (Regular)', price: '92.00', available: true, eta: { preparationMinutes: 10, travelMinutes: 12, estimatedDeliveryMinutes: 22 } };
const paneer = { ...regular, id: 'D2725', name: 'Kadai Paneer' };
const emptyCart = { restaurant: null, items: [], totalAmount: '0.00', eta: null };

function setup(message: string, context = initialConversationContext(), items = [regular, paneer]) {
  const call = vi.fn(async (name: string): Promise<Record<string, unknown>> => {
    if (name === 'get_menu') return { restaurant, items };
    if (name === 'view_cart') return emptyCart;
    if (name === 'add_to_cart') return { ...emptyCart, items: [{ dishId: regular.id, quantity: 1 }] };
    return { items: [{ restaurant, matchingDishes: items }] };
  });
  const guard = new GenieToolGuard({ call } as unknown as GenieMcpSession, context, message, 12, async () => undefined, () => undefined, new AbortController().signal);
  return { guard, call, context };
}

describe('multi-turn MCP-backed references', () => {
  it('resolves absolute and relative follow-up edits from the authoritative cart', () => {
    const items = [{ dishId: 'D2724', name: 'Chole Bhature Combo', quantity: 2 }];
    expect(resolveCartEdit('Actually, I only need one.', items)).toEqual({ kind: 'update', dishId: 'D2724', quantity: 1 });
    expect(resolveCartEdit('Make it two.', items)).toEqual({ kind: 'update', dishId: 'D2724', quantity: 2 });
    expect(resolveCartEdit('Reduce it by one.', items)).toEqual({ kind: 'update', dishId: 'D2724', quantity: 1 });
    expect(resolveCartEdit('Add one more.', items)).toEqual({ kind: 'update', dishId: 'D2724', quantity: 3 });
    expect(resolveCartEdit('Remove that item.', items)).toEqual({ kind: 'remove', dishId: 'D2724', quantity: 0 });
    expect(resolveCartEdit('I only need one.', [...items, { dishId: 'D2725', name: 'Dosa', quantity: 1 }])).toEqual({ kind: 'clarify' });
    expect(resolveCartEdit('Reduce Chole Bhature Combo by one.', [...items, { dishId: 'D2725', name: 'Dosa', quantity: 1 }])).toEqual({ kind: 'update', dishId: 'D2724', quantity: 1 });
  });
  it('retains verified result IDs in bounded context and exposes displayed IDs to the next turn', async () => {
    const first = setup('Find vegetarian dishes');
    await first.guard.execute('search_restaurants', { search: 'Urban Junction 109' }, 'search');
    expect(first.context.recentDishes.map((item) => item.id)).toEqual(['D2724', 'D2725']);
    rememberPresentedDishes(first.context, '- Pav Bhaji (Regular)\n- Kadai Paneer');
    const restored = conversationContextSchema.parse(JSON.parse(JSON.stringify(first.context)));
    expect(restored.presentedDishIds).toEqual(['D2724', 'D2725']);
    expect(restored.presentedOrderReliable).toBe(true);
    const prompt = buildGenieSystemPrompt({ diet: 'veg', allergens: [], city: 'Bengaluru', deliveryAddress: null, preferredSpiceLevel: null, preferredCuisines: [], dislikedIngredients: [], defaultBudget: null } as never, restored);
    expect(prompt).toContain('dishId":"D2724');
    expect(prompt).toContain('search_restaurants.search');
    expect(prompt).toContain('cuisine is only for cuisine categories');
    expect(resolveDishReference(restored, 'Add the regular Pav Bhaji')).toEqual({ kind: 'dish', dishId: 'D2724' });
    expect(resolveDishReference(restored, 'Add the second option')).toEqual({ kind: 'dish', dishId: 'D2725' });
    expect(resolveDishReference(restored, 'Add the Kadai Paneer')).toEqual({ kind: 'dish', dishId: 'D2725' });
    expect(directCartAction(restored, 'Add the second option')).toEqual({ kind: 'add', dishId: 'D2725', quantity: 1 });
    expect(directCartAction(restored, 'Add the regular Pav Bhaji to my cart.')).toEqual({ kind: 'add', dishId: 'D2724', quantity: 1 });
    rememberPresentedDishes(restored, 'Try Pav Bhaji tonight.');
    expect(restored.presentedDishIds).toEqual(['D2724']);
    restored.lastDishId = 'D2724';
    expect(directCartAction(restored, 'Make it two')).toEqual({ kind: 'update', dishId: 'D2724', quantity: 2 });
    expect(directCartAction(restored, 'Add two Pav Bhaji')).toEqual({ kind: 'add', dishId: 'D2724', quantity: 2 });
    expect(directCartAction(restored, 'Add a couple of Pav Bhaji')).toBeNull();
  });

  it('uses the stored ID directly, then checks the current MCP menu and cart before mutation', async () => {
    const context = initialConversationContext();
    rememberToolReferences(context, 'search_restaurants', { items: [{ restaurant, matchingDishes: [regular] }] });
    rememberPresentedDishes(context, 'Try Pav Bhaji (Regular).');
    context.constraints.diet = 'veg';
    context.constraints.allergens = ['peanut'];
    context.constraints.maxBudget = 300;
    context.constraints.maxEtaMinutes = 30;
    const second = setup('Add the regular Pav Bhaji to my cart', context, [regular]);
    await second.guard.execute('add_to_cart', { dishId: 'D9999', quantity: 1 }, 'add');
    expect(second.call.mock.calls.map(([name]) => name)).toEqual(['get_menu', 'view_cart', 'add_to_cart']);
    expect(second.call).toHaveBeenCalledWith('get_menu', expect.objectContaining({ dishId: 'D2724', diet: 'veg', allergens: ['peanut'] }), expect.anything());
    expect(second.call).toHaveBeenCalledWith('add_to_cart', expect.objectContaining({ dishId: 'D2724' }), expect.anything());
  });

  it('asks for clarification on ambiguous names and unverified positions', async () => {
    const context = initialConversationContext();
    rememberToolReferences(context, 'search_restaurants', { items: [{ restaurant, matchingDishes: [regular, { ...paneer, name: 'Pav Bhaji (Large)' }] }] });
    rememberPresentedDishes(context, 'Pav Bhaji (Regular) and Pav Bhaji (Large) are available.');
    expect(resolveDishReference(context, 'Add the second option')).toEqual({ kind: 'ambiguous' });
    expect(directCartAction(context, 'Add the second option')).toEqual({ kind: 'clarify' });
    const second = setup('Add Pav Bhaji', context);
    await expect(second.guard.execute('add_to_cart', { dishId: 'D2724' }, 'add')).rejects.toMatchObject({ code: 'DISH_REFERENCE_AMBIGUOUS' });
    expect(second.call).not.toHaveBeenCalled();
  });

  it('does not mistake a dish name nested inside another recommendation for a separate option', () => {
    const context = initialConversationContext();
    rememberToolReferences(context, 'get_menu', { restaurant, items: [{ ...regular, id: 'D1111', name: 'Mysore Masala Dosa (Regular)' }, { ...paneer, id: 'D2222', name: 'Masala Dosa' }] });
    rememberPresentedDishes(context, '* Mysore Masala Dosa (Regular)');
    expect(context.presentedDishIds).toEqual(['D1111']);
  });

  it('does not share references across conversations and rejects stale recommendations', async () => {
    const a = initialConversationContext();
    const b = initialConversationContext();
    rememberToolReferences(a, 'get_menu', { restaurant, items: [regular] });
    rememberPresentedDishes(a, 'Try Pav Bhaji (Regular).');
    expect(resolveDishReference(b, 'Add the regular Pav Bhaji')).toEqual({ kind: 'none' });
    const stale = setup('Add the regular Pav Bhaji', a, []);
    await expect(stale.guard.execute('add_to_cart', {}, 'add')).rejects.toMatchObject({ code: 'DISH_INCOMPATIBLE' });
    expect(stale.call.mock.calls.map(([name]) => name)).toEqual(['get_menu']);
  });

  it('does not reuse prior prices, budget, or ETA without current validation', async () => {
    const context = initialConversationContext();
    rememberToolReferences(context, 'get_menu', { restaurant, items: [regular] });
    rememberPresentedDishes(context, 'Try Pav Bhaji (Regular).');
    context.constraints.maxBudget = 100;
    context.constraints.maxEtaMinutes = 30;
    const nowExpensive = setup('Add the regular Pav Bhaji', context, [{ ...regular, price: '110.00' }]);
    await expect(nowExpensive.guard.execute('add_to_cart', {}, 'add')).rejects.toMatchObject({ code: 'BUDGET_EXCEEDED' });
    expect(nowExpensive.call).not.toHaveBeenCalledWith('add_to_cart', expect.anything(), expect.anything());
    const nowSlow = setup('Add the regular Pav Bhaji', context, [{ ...regular, eta: { preparationMinutes: 25, travelMinutes: 12, estimatedDeliveryMinutes: 37 } }]);
    await expect(nowSlow.guard.execute('add_to_cart', {}, 'add')).rejects.toMatchObject({ code: 'ETA_EXCEEDED' });
  });
});
