import type { APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { test, expect } from '../fixtures/auth.fixture';

// The delivery pages are delivery-service's micro-frontend (/mfe/delivery/remote.js), so these
// tests run against the real stack without route mocks: a paid order gets a delivery booked from
// the event feed, and both custom elements render it inside their shadow roots.

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function placePaidOrder(request: APIRequestContext, customerToken: string, adminToken: string) {
  const product = await request.post('/api/v1/products', {
    headers: bearer(adminToken),
    data: {
      name: `Delivery ${randomUUID().slice(0, 8)}`, description: 'Delivery micro-frontend fixture',
      price: 12.5, stockQuantity: 5, category: 'Training',
    },
  });
  expect(product.ok()).toBe(true);
  const { id: productId } = await product.json();

  const cart = await request.post('/api/v1/cart/items', { headers: bearer(customerToken), data: { productId, quantity: 1 } });
  expect(cart.ok()).toBe(true);
  const order = await request.post('/api/v1/orders', {
    headers: bearer(customerToken),
    data: { street: 'Main 1', city: 'Warsaw', state: 'Mazovia', zipCode: '00-001', country: 'Poland' },
  });
  expect(order.status()).toBe(201);
  const { id: orderId } = await order.json();

  const payment = await request.post('/api/v1/payments', {
    headers: { ...bearer(customerToken), 'Idempotency-Key': randomUUID() },
    data: {
      orderId,
      card: { number: '4242 4242 4242 4242', expiryMonth: 12, expiryYear: 2099, cvc: '123', holderName: 'Delivery Tester' },
    },
  });
  expect(payment.ok()).toBe(true);
  expect((await payment.json()).status).toBe('CAPTURED');

  // delivery-service reads the event feed every few seconds and books the delivery.
  await expect
    .poll(async () => (await request.get(`/api/v1/orders/${orderId}/delivery`, { headers: bearer(customerToken) })).status(), {
      timeout: 30_000,
    })
    .toBe(200);
  return orderId as number;
}

test.describe('Delivery micro-frontend', () => {
  test.setTimeout(60_000);

  test('a paid order shows its courier delivery, and the admin list links to it', async ({ authenticatedPage, adminPage }) => {
    // given
    const { page, token } = authenticatedPage;
    const orderId = await placePaidOrder(page.request, token, adminPage.token);

    // when
    await page.goto(`/orders/${orderId}`);
    await page.getByTestId('order-details-delivery-link').click();

    // then
    await expect(page).toHaveURL(new RegExp(`/orders/${orderId}/delivery$`));
    await expect(page.getByTestId('order-delivery-remote-unavailable')).toHaveCount(0);
    await expect(page.getByTestId('delivery-tracking')).toBeVisible();
    await expect(page.getByTestId('delivery-tracking-code')).not.toBeEmpty();
    await expect(page.getByTestId('delivery-status')).toBeVisible();
    await expect(page.getByTestId('delivery-event').first()).toBeVisible();

    // when
    await adminPage.page.goto('/deliveries');

    // then
    await expect(adminPage.page.getByTestId('deliveries-remote-unavailable')).toHaveCount(0);
    await expect(adminPage.page.getByTestId('delivery-list')).toBeVisible();
    const row = adminPage.page.getByTestId('delivery-row-order').filter({ hasText: `#${orderId}` });
    await expect(row).toBeVisible();

    // when
    await row.click();

    // then
    await expect(adminPage.page).toHaveURL(new RegExp(`/orders/${orderId}/delivery$`));
    await expect(adminPage.page.getByTestId('delivery-tracking')).toBeVisible();
  });
});
