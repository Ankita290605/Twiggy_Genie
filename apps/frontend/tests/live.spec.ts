import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.skip(process.env.PHASE5_LIVE !== '1', 'Explicit live verification only');
test.use({ trace: 'off' });
test('one real browser Genie commerce workflow', async ({ page }) => {
  // One live Gemini discovery; later browser actions are deterministic guarded commerce calls.
  test.setTimeout(450000);
  const email = `phase5-${Date.now()}@example.test`;
  const password = `Aa1!${randomBytes(18).toString('base64url')}`;
  mkdirSync('screenshots', { recursive: true });
  writeFileSync('screenshots/live-user.json', JSON.stringify({ email }));
  const chatEvents: string[] = [];
  const started = new Map<import('@playwright/test').Request, number>();
  const timings: Array<{ path: string; ms: number }> = [];
  page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) started.set(request, performance.now()); });
  page.on('requestfinished', (request) => {
    const begin = started.get(request);
    if (begin !== undefined) timings.push({ path: new URL(request.url()).pathname.replace(/\/conversations\/[^/]+/, '/conversations/:id'), ms: Math.round(performance.now() - begin) });
    started.delete(request);
  });
  page.on('response', (response) => {
    if (response.url().includes('/api/genie/conversations/') && response.url().endsWith('/chat')) chatEvents.push(`chat:${response.status()}`);
  });
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Phase Five Test');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/onboarding/, { timeout: 45000 });
  await page.getByText('peanut', { exact: true }).click();
  await page.getByLabel(/Default meal budget/).fill('1500');
  await page.getByRole('button', { name: 'Continue to location' }).click();
  await page.getByLabel('City').selectOption('Bengaluru');
  await page.getByLabel('Delivery address').fill('14 MG Road, Bengaluru');
  await page.getByText(/I confirm this is the address/).click();
  await page.getByRole('button', { name: 'Save and start exploring' }).click();
  await expect(page).toHaveURL('http://localhost:5173/', { timeout: 45000 });
  await page.getByLabel('Message Genie').fill('Find vegetarian dishes in Bengaluru without peanuts, within 60 minutes and a total cart budget of INR 1500. Show me the options.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Searching restaurants', { exact: false }).first()).toBeVisible({ timeout: 180000 });
  await expect(page.getByRole('button', { name: 'Add to cart' }).first()).toBeVisible({ timeout: 180000 });
  await expect(page.getByRole('button', { name: 'Stop generation' })).toHaveCount(0, { timeout: 180000 });
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await expect(page.getByRole('button', { name: 'Add to cart' }).first()).toBeEnabled({ timeout: 125000 });
  await expect(page.getByRole('button', { name: /^(Open|Collapse) cart, 1 items$/ })).toBeVisible({ timeout: 10000 });
  const quantityResponse = page.waitForResponse((response) => response.url().endsWith('/actions') && response.request().method() === 'POST', { timeout: 125000 });
  await page.getByRole('button', { name: /^Increase / }).first().click();
  expect((await quantityResponse).status()).toBe(200);
  const quantity = await page.evaluate(async () => {
    const response = await fetch('/api/cart', { credentials: 'include' });
    return response.ok ? (await response.json()).items?.[0]?.quantity : null;
  });
  expect(quantity).toBe(2);
  await page.getByRole('button', { name: 'Review checkout' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Review your order' })).toBeVisible({ timeout: 125000 });
  const before = await page.evaluate(async () => {
    const response = await fetch('/api/orders?limit=30', { credentials: 'include' });
    return { status: response.status, items: response.ok ? (await response.json()).items : null };
  });
  expect(before.status).toBe(200);
  expect(before.items).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm order' }).click();
  await expect(page.getByRole('dialog', { name: 'Order placed' })).toBeVisible({ timeout: 125000 });
  const placed = await page.evaluate(async () => {
    const [orders, cart] = await Promise.all([fetch('/api/orders?limit=30', { credentials: 'include' }), fetch('/api/cart', { credentials: 'include' })]);
    return { orders: orders.ok ? (await orders.json()).items?.length : null, cartItems: cart.ok ? (await cart.json()).items?.length : null };
  });
  expect(placed.orders).toBe(1);
  expect(placed.cartItems).toBe(0);
  await page.getByRole('link', { name: 'Track order' }).click();
  await expect(page).toHaveURL(/\/orders\//);
  await expect(page.getByRole('heading', { name: /Placed|Accepted|Preparing|Out for delivery|Delivered/ })).toBeVisible({ timeout: 45000 });
  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: 'My orders' })).toBeVisible({ timeout: 45000 });
  await expect(page.getByText('Order ', { exact: false }).first()).toBeVisible({ timeout: 45000 });
  expect(chatEvents.some((event) => event === 'chat:200')).toBe(true);
  console.log('Live endpoint timings (ms; browser observation):', JSON.stringify(timings.filter((entry) => /chat|actions|\/cart$|\/orders/.test(entry.path))));
});
