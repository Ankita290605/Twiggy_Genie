import { expect, test } from '@playwright/test';

test('closing a high-value preview keeps chat approval bound to one server confirmation', async ({ page }) => {
  const id = 'ed33408f-6f85-4cc1-8ced-669be646c154';
  const confirmationId = 'd7e59f5f-9204-4c0e-a5f2-3ce240f4a789';
  const expiresAt = new Date(Date.now() + 300000).toISOString();
  const user = { id: 'u-browser-checkout', name: 'Test Guest', email: 'checkout@example.test', accountType: 'standard' };
  const profile = { userId: user.id, deliveryAddress: '12 Barakhamba Road, Connaught Place, New Delhi', city: 'Delhi', latitude: null, longitude: null, locationSource: 'user', diet: 'veg', allergens: [], defaultBudget: 3500, preferredSpiceLevel: null, preferredCuisines: [], dislikedIngredients: [] };
  const restaurant = { id: 'R009', name: 'Dragon Express 9', city: 'Delhi', isOpen: true };
  const item = { dishId: 'D0219', name: 'Chole Bhature (Regular)', quantity: 9, unitPrice: '272.00', subtotal: '2448.00', issues: [] };
  const fullCart = { id: 'cart-1', version: 1, restaurant, items: [item], totalAmount: '2448.00', eta: { estimatedDeliveryMinutes: 28 }, issues: [], defaultBudget: '3500.00' };
  const emptyCart = { ...fullCart, version: 2, restaurant: null, items: [], totalAmount: '0.00', eta: null };
  const preview = { confirmationId, expiresAt, cartVersion: 1, restaurant, items: [item], totalAmount: '2448.00', estimatedDeliveryMinutes: 28, estimatedDeliveryAt: new Date(Date.now() + 1680000).toISOString(), deliveryAddress: profile.deliveryAddress, requiresExtraConfirmation: true };
  const order = { id: 'c0dc4eab-1500-4dd1-a683-2f6654d73332', status: 'PLACED', totalAmount: '2448.00', deliveryAddress: profile.deliveryAddress, estimatedDeliveryAt: preview.estimatedDeliveryAt, createdAt: new Date().toISOString(), nextStatusAt: null, items: [{ dishId: item.dishId, name: item.name, quantity: 9, subtotal: '2448.00' }], history: [{ previousStatus: null, newStatus: 'PLACED', createdAt: new Date().toISOString() }] };
  const summary = { id, title: 'Checkout test', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const messages: Array<{ id: string; role: 'user' | 'assistant'; content: { text: string }; createdAt: string }> = [];
  const chatIds: string[] = [];
  let pending: 'AWAITING_CONFIRMATION' | 'AWAITING_EXTRA_CONFIRMATION' | null = null;
  let orderCount = 0;
  let previews = 0;
  let cancellations = 0;

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!path.startsWith('/api/')) return route.continue();
    const reply = (value: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
    if (path === '/api/auth/me') return reply({ success: true, data: { user, profile } });
    if (path === '/api/cart') return reply(orderCount ? emptyCart : fullCart);
    if (path === '/api/orders') return reply({ items: orderCount ? [order] : [], page: 1, hasMore: false });
    if (path === '/api/genie/conversations' && request.method() === 'GET') return reply({ items: [summary] });
    if (path === '/api/genie/conversations' && request.method() === 'POST') return reply({ conversation: summary }, 201);
    if (path === `/api/genie/conversations/${id}`) return reply({ conversation: { ...summary, messages, pendingApproval: pending ? { state: pending, expiresAt, totalAmount: '2448.00' } : null, constraints: { diet: 'veg', allergens: [], maxBudget: 3500, maxEtaMinutes: null, cuisine: null, spiceLevel: null }, destination: { city: 'Delhi', deliveryAddress: profile.deliveryAddress } } });
    if (path === `/api/genie/conversations/${id}/actions`) {
      if (request.postDataJSON()?.type === 'cancel_checkout') cancellations++;
      return reply({ events: [] });
    }
    if (path === `/api/genie/conversations/${id}/chat`) {
      chatIds.push(id);
      const message = (request.postDataJSON() as { message: string }).message;
      messages.push({ id: `user-${messages.length}`, role: 'user', content: { text: message }, createdAt: new Date().toISOString() });
      let answer = '';
      const events: Array<{ type: string; id?: string; delta?: string; data?: unknown }> = [];
      if (message === 'Show me the order preview.') {
        previews++;
        pending = 'AWAITING_CONFIRMATION';
        events.push({ type: 'data-genie', data: { kind: 'confirmation_required', data: { stage: 'normal', preview } } });
        answer = 'Order preview: INR 2448.00. Please confirm in a separate message.';
      } else if (message === 'Yes, confirm my order.' && pending === 'AWAITING_CONFIRMATION') {
        pending = 'AWAITING_EXTRA_CONFIRMATION';
        events.push({ type: 'data-genie', data: { kind: 'confirmation_required', data: { stage: 'high_value', totalAmount: '2448.00', expiresAt } } });
        answer = 'This order totals INR 2448.00. Please confirm once more.';
      } else if (message.startsWith('Yes, I approve the final total') && pending === 'AWAITING_EXTRA_CONFIRMATION') {
        pending = null;
        orderCount++;
        events.push({ type: 'data-genie', data: { kind: 'order_placed', data: { order } } });
        answer = `Your order was placed. Order ID: ${order.id}.`;
      } else {
        answer = 'No active approval was found.';
      }
      messages.push({ id: `assistant-${messages.length}`, role: 'assistant', content: { text: answer }, createdAt: new Date().toISOString() });
      events.push({ type: 'text-delta', id: 'answer', delta: answer });
      events.push({ type: 'data-genie', data: { kind: 'complete', data: { metrics: { outcome: 'completed' } } } });
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') });
    }
    return reply({ error: { code: 'UNMOCKED', message: path } }, 404);
  });

  await page.goto('/');
  const send = async (message: string) => {
    await page.getByLabel('Message Genie').fill(message);
    await page.getByRole('button', { name: 'Send message' }).click();
  };
  await send('Show me the order preview.');
  await expect(page.getByRole('dialog', { name: 'Review your order' })).toBeVisible();
  await page.getByRole('button', { name: 'Close Review your order' }).click();
  await expect(page.getByRole('dialog', { name: 'Review your order' })).not.toBeVisible();
  expect(pending).toBe('AWAITING_CONFIRMATION');
  expect(cancellations).toBe(0);

  await send('Yes, confirm my order.');
  await expect(page.getByText('This order totals INR 2448.00. Please confirm once more.')).toBeVisible();
  expect(pending).toBe('AWAITING_EXTRA_CONFIRMATION');
  expect(orderCount).toBe(0);
  await send('Yes, I approve the final total of ₹2448 for delivery to 12 Barakhamba Road, Connaught Place, New Delhi. Place my order.');
  await expect(page.getByRole('dialog', { name: 'Order placed' })).toBeVisible();
  expect({ previews, orderCount, cancellations, chatIds }).toEqual({ previews: 1, orderCount: 1, cancellations: 0, chatIds: [id, id, id] });
  await page.getByRole('button', { name: 'Close Order placed' }).click();
  await page.locator('button[aria-label="Open cart, 0 items"]:visible').first().click();
  await expect(page.locator('h3:visible').filter({ hasText: 'Your next favourite meal starts here.' })).toBeVisible();
});
