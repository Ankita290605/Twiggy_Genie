import { expect, test, type Page } from '@playwright/test';

const user = { id: 'u-visual', name: 'Avery Guest', email: 'avery@example.test', accountType: 'standard' };
const profile = { userId: user.id, deliveryAddress: '14 MG Road, Bengaluru', city: 'Bengaluru', latitude: null, longitude: null, locationSource: 'user', diet: 'veg', allergens: ['peanut'], defaultBudget: 500, preferredSpiceLevel: 2, preferredCuisines: ['Indian'], dislikedIngredients: [] };
const restaurant = { id: 'R001', name: 'Garden Table', city: 'Bengaluru', cuisine: 'South Indian', rating: 4.5, isOpen: true, orderable: true };
const dish = { id: 'D0001', restaurantId: 'R001', restaurantName: restaurant.name, name: 'Crisp Masala Dosa', price: '180.00', vegType: 'veg', spiceLevel: 2, allergens: [], available: true, eta: { estimatedDeliveryMinutes: 28 } };
const emptyCart = { id: 'c1', version: 0, restaurant: null, items: [], totalAmount: '0.00', eta: null, issues: [], defaultBudget: '500.00' };
const fullCart = { ...emptyCart, version: 1, restaurant, items: [{ dishId: dish.id, name: dish.name, quantity: 1, unitPrice: dish.price, subtotal: dish.price, issues: [] }], totalAmount: dish.price, eta: { estimatedDeliveryMinutes: 28 } };
const preview = { confirmationId: 'd7e59f5f-9204-4c0e-a5f2-3ce240f4a789', expiresAt: new Date(Date.now() + 300000).toISOString(), cartVersion: 1, restaurant, items: fullCart.items, totalAmount: dish.price, estimatedDeliveryMinutes: 28, estimatedDeliveryAt: new Date(Date.now() + 1680000).toISOString(), deliveryAddress: profile.deliveryAddress, requiresExtraConfirmation: false };
const order = { id: 'c0dc4eab-1500-4dd1-a683-2f6654d73332', status: 'PLACED', totalAmount: dish.price, deliveryAddress: profile.deliveryAddress, estimatedDeliveryAt: preview.estimatedDeliveryAt, createdAt: new Date().toISOString(), nextStatusAt: null, items: [{ dishId: dish.id, name: dish.name, quantity: 1, subtotal: dish.price }], history: [{ newStatus: 'PLACED', previousStatus: null, createdAt: new Date().toISOString() }] };
const conversation = { id: 'ed33408f-6f85-4cc1-8ced-669be646c154', title: 'A dinner idea', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), pendingApproval: null, constraints: { diet: 'veg', allergens: ['peanut'], maxBudget: 500, maxEtaMinutes: 35, cuisine: null, spiceLevel: null }, messages: [{ id: 'm1', role: 'user', content: { text: 'Find a vegetarian dinner without peanuts under ₹500 within 35 minutes.' }, createdAt: new Date().toISOString() }, { id: 'm2', role: 'assistant', content: { text: 'Crisp Masala Dosa at Garden Table fits your saved requirements.' }, createdAt: new Date().toISOString() }] };

async function mockApi(page: Page, authenticated: boolean, state: { cart: typeof emptyCart | typeof fullCart; conversation?: typeof conversation } = { cart: fullCart }) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (!path.startsWith('/api/')) return route.continue();
    const reply = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (path === '/api/auth/me') return authenticated ? reply({ success: true, data: { user, profile } }) : reply({ error: { code: 'UNAUTHORIZED', message: 'Sign in.' } }, 401);
    if (path === '/api/cart') return reply(state.cart);
    if (path === '/api/genie/conversations' && route.request().method() === 'POST') return reply({ conversation }, 201);
    if (path === '/api/genie/conversations' && route.request().method() === 'GET') return reply({ items: [state.conversation ?? conversation], page: 1, hasMore: false });
    if (path === `/api/genie/conversations/${conversation.id}`) return reply({ conversation: state.conversation ?? conversation });
    if (path === `/api/genie/conversations/${conversation.id}/chat`) {
      const text = (route.request().postDataJSON() as { message: string }).message;
      const prior = state.conversation ?? conversation;
      state.conversation = { ...prior, messages: [
        ...prior.messages,
        { id: `m-user-${prior.messages.length}`, role: 'user', content: { text }, createdAt: new Date().toISOString() },
        { id: `m-assistant-${prior.messages.length}`, role: 'assistant', content: { text: 'Here is a live catalogue option that matches your preferences.', calls: [], presentations: [{ kind: 'catalogue', toolCallId: 'visual-call', data: { restaurants: [restaurant], dishes: [dish] } }] }, createdAt: new Date().toISOString() },
      ] } as typeof conversation;
      const events = [
        { type: 'data-genie', data: { kind: 'tool_start', tool: 'search_restaurants', toolCallId: 'visual-call' } },
        { type: 'data-genie', data: { kind: 'tool_result', tool: 'search_restaurants', toolCallId: 'visual-call', data: { durationMs: 810 } } },
        { type: 'data-genie', data: { kind: 'catalogue', tool: 'search_restaurants', toolCallId: 'visual-call', data: { restaurants: [restaurant], dishes: [dish] } } },
        { type: 'text-delta', id: 'visual-text', delta: 'Here is a live catalogue option that matches your preferences.' },
        { type: 'data-genie', data: { kind: 'complete', data: { outcome: 'completed' } } },
      ];
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') });
    }
    if (path === '/api/restaurants') return reply({ items: [{ restaurant, matchingDishes: [dish] }], page: 1, hasMore: false });
    if (path === `/api/restaurants/${restaurant.id}/menu`) return reply({ restaurant, items: [dish], page: 1, hasMore: false });
    if (path === '/api/orders') return reply({ items: [order], page: 1, hasMore: false });
    if (path === `/api/orders/${order.id}`) return reply(order);
    if (path.endsWith('/actions')) return reply({ events: [{ kind: 'confirmation_required', data: { stage: 'normal', preview } }] });
    if (path === '/api/profile') return reply({ success: true, data: { profile } });
    return reply({ error: { code: 'UNMOCKED', message: path } }, 404);
  });
}

test('historical cards stay attached to their assistant turns after reopening', async ({ page }) => {
  const secondDish = { ...dish, id: 'D0002', name: 'Golden Masala Dosa' };
  const snapshot = (toolCallId: string, item: typeof dish) => [{ kind: 'catalogue' as const, toolCallId, data: { restaurants: [restaurant], dishes: [item] } }];
  const history = { ...conversation, messages: [
    { id: 'm1', role: 'user', content: { text: 'First discovery' }, createdAt: '2026-01-01T10:00:00.000Z' },
    { id: 'm2', role: 'assistant', content: { text: 'First result', calls: [], presentations: snapshot('first-call', dish) }, createdAt: '2026-01-01T10:00:01.000Z' },
    { id: 'm3', role: 'user', content: { text: 'Second discovery' }, createdAt: '2026-01-01T10:00:02.000Z' },
    { id: 'm4', role: 'assistant', content: { text: 'Second result', calls: [], presentations: snapshot('second-call', secondDish) }, createdAt: '2026-01-01T10:00:03.000Z' },
  ] } as typeof conversation;
  await mockApi(page, true, { cart: emptyCart, conversation: history });
  for (let visit = 0; visit < 2; visit++) {
    await page.goto('/');
    await page.getByRole('button', { name: 'A dinner idea', exact: true }).click();
    await expect(page.locator('.food-card')).toHaveCount(2);
    const texts = await page.locator('.message-markdown').allTextContents();
    expect(texts).toEqual(['First discovery', 'First result', 'Second discovery', 'Second result']);
    await expect(page.getByText('Earlier recommendation')).toHaveCount(2);
  }
});

test('rapid sends produce one error, recover, and cannot leak into a switched conversation', async ({ page }) => {
  await mockApi(page, true, { cart: emptyCart });
  let calls = 0;
  const gates: Array<() => void> = [];
  await page.route(`**/api/genie/conversations/${conversation.id}/chat`, async (route) => {
    calls++;
    if (calls === 1) {
      await new Promise<void>((resolve) => { gates.push(resolve); });
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"type":"data-genie","data":{"kind":"execution_error","code":"GENIE_BUSY","data":{"message":"One request failed."}}}\n\ndata: {"type":"data-genie","data":{"kind":"complete"}}\n\n' });
    } else if (calls === 2) {
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"type":"text-delta","id":"recovery","delta":"Recovered."}\n\ndata: {"type":"data-genie","data":{"kind":"complete"}}\n\n' });
    } else {
      await new Promise<void>((resolve) => { gates.push(resolve); });
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"type":"text-delta","id":"stale","delta":"Stale answer."}\n\n' }).catch(() => undefined);
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'A dinner idea', exact: true }).click();
  const composer = page.getByLabel('Message Genie');
  await composer.fill('First request');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => calls).toBe(1);
  await composer.fill('Accidental duplicate');
  await composer.press('Enter');
  expect(calls).toBe(1);
  gates.shift()?.();
  await expect(page.getByRole('alert').filter({ hasText: 'One request failed.' })).toHaveCount(1);
  await composer.fill('Recovery request');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => calls).toBe(2);
  await expect(page.getByRole('alert').filter({ hasText: 'One request failed.' })).toHaveCount(0);
  await composer.fill('Third request');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => calls).toBe(3);
  await page.getByRole('button', { name: 'New conversation' }).click();
  gates.shift()?.();
  await expect(page.getByRole('heading', { name: 'Crave better.' })).toBeVisible();
  await expect(page.getByText('Stale answer.')).toHaveCount(0);
});

test('quick discovery sends a preference-aware Genie chat request', async ({ page }) => {
  await mockApi(page, true, { cart: emptyCart });
  await page.goto('/');
  const composer = page.getByLabel('Message Genie');
  await composer.fill(Array.from({ length: 10 }, () => 'A thoughtful dinner idea').join('\n'));
  const height = await composer.evaluate((node) => node.getBoundingClientRect().height);
  expect(height).toBeGreaterThan(40);
  expect(height).toBeLessThanOrEqual(136);
  await composer.fill('');
  const sent = page.waitForRequest((request) => request.url().endsWith(`/api/genie/conversations/${conversation.id}/chat`));
  await page.getByRole('button', { name: /Spicy cravings/ }).click();
  const request = await sent;
  expect(request.postDataJSON()).toEqual({ message: 'Find spicy dishes in Bengaluru that fit my saved diet and allergen requirements.' });
});

const sizes = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
];
for (const size of sizes) for (const theme of ['light', 'dark'] as const) {
  test(`${size.name} ${theme} visual states`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript((choice) => localStorage.setItem('twiggy-theme', choice), theme);
    await mockApi(page, false);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    await page.waitForTimeout(550);
    await page.screenshot({ path: `screenshots/${size.name}-${theme}-login.png`, fullPage: true });
    await page.unrouteAll();
    const state: { cart: typeof emptyCart | typeof fullCart } = { cart: emptyCart };
    await mockApi(page, true, state);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Crave better.' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Quick discovery' })).toBeVisible();
    if (size.name === 'desktop' || size.name === 'laptop') {
      await expect(page.getByRole('region', { name: 'Quick discovery' })).toBeInViewport();
      await expect(page.locator('.app-frame')).not.toHaveClass(/cart-expanded/);
      expect(await page.evaluate(() => {
        const actions = document.querySelector('[aria-label="Quick discovery"]')?.getBoundingClientRect();
        const composer = document.querySelector('.composer-wrap')?.getBoundingClientRect();
        return Boolean(actions && composer && actions.bottom < composer.top);
      })).toBe(true);
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `screenshots/${size.name}-${theme}-welcome.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (size.name === 'desktop' || size.name === 'mobile') {
      state.cart = fullCart;
      await page.reload();
      await page.evaluate(() => document.fonts.ready);
      if (size.name === 'mobile') await page.getByRole('button', { name: 'Open conversations' }).click();
      await page.getByRole('button', { name: 'A dinner idea', exact: true }).click();
      await expect(page.getByText('Crisp Masala Dosa at Garden Table fits')).toBeVisible();
      await page.getByLabel('Message Genie').fill('Show another suitable dish');
      await page.getByRole('button', { name: 'Send message' }).click();
      await expect(page.getByRole('button', { name: 'Add to cart' }).first()).toBeVisible();
      await page.getByRole('button', { name: 'Add to cart' }).first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `screenshots/${size.name}-${theme}-conversation.png`, fullPage: true });
      if (size.name === 'mobile') await page.getByRole('button', { name: /Open cart/ }).first().click();
      else {
        await expect(page.locator('.app-frame')).toHaveClass(/cart-expanded/);
        await page.getByRole('button', { name: /Collapse cart/ }).click();
        await expect(page.locator('.app-frame')).not.toHaveClass(/cart-expanded/);
        await page.getByRole('button', { name: /Open cart/ }).click();
        await expect(page.locator('.app-frame')).toHaveClass(/cart-expanded/);
        await page.waitForTimeout(300);
      }
      await page.screenshot({ path: `screenshots/${size.name}-${theme}-cart.png`, fullPage: true });
      await page.getByRole('button', { name: 'Review checkout' }).last().click();
      await expect(page.getByRole('dialog', { name: 'Review your order' })).toBeVisible();
      await page.screenshot({ path: `screenshots/${size.name}-${theme}-checkout.png`, fullPage: true });
      await page.goto(`/orders/${order.id}`);
      await expect(page.getByRole('heading', { name: 'Placed' })).toBeVisible();
      await page.screenshot({ path: `screenshots/${size.name}-${theme}-order.png`, fullPage: true });
      await page.goto('/profile');
      await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
      await page.screenshot({ path: `screenshots/${size.name}-${theme}-profile.png`, fullPage: true });
    }
  });
}
