import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://localhost:4011/__mock/reset');
});

test('sign in with the 2-step code, switch checkout off, see it in the audit log', async ({
  page,
}) => {
  await page.goto('/kill-switches');
  await expect(page).toHaveURL(/\/sign-in\?next=/);

  await page.getByTestId('sign-in-email').fill('ola@nexahub.ng');
  await page.getByTestId('sign-in-password').fill('nexa-admin');
  await page.getByTestId('sign-in-submit').click();
  await page.getByTestId('two-step-code').fill('123456');
  await page.getByTestId('two-step-submit').click();

  await expect(page.getByTestId('role-badge')).toHaveText('Super-admin');
  await page.getByTestId('ks-checkout-toggle').click();
  await page.getByTestId('ks-dialog-reason').fill('Provider incident: duplicate charges.');
  await page.getByTestId('ks-dialog-typed').fill('Checkout');
  await page.getByTestId('ks-dialog-confirm').click();
  await expect(page.getByTestId('ks-checkout-state')).toHaveText('Switched off');

  // A phone on the same mock server is refused at checkout.
  const api = 'http://localhost:4011';
  const otp = await (
    await page.request.post(`${api}/v1/auth/otp/request`, {
      data: { phone: '+2348055550000', channel: 'sms' },
    })
  ).json();
  const signedIn = await (
    await page.request.post(`${api}/v1/auth/otp/verify`, {
      data: { challengeId: otp.challengeId, code: '123456', deviceId: 'e2e' },
    })
  ).json();
  const order = await page.request.post(`${api}/v1/orders`, {
    headers: { Authorization: `Bearer ${signedIn.accessToken}`, 'Idempotency-Key': 'e2e-1' },
    data: { productId: 'prd_002', expectedPrice: { amountKobo: 1, currency: 'NGN' } },
  });
  expect(order.status()).toBe(503);
  expect((await order.json()).code).toBe('CHECKOUT_DISABLED');

  await page.getByTestId('nav-audit_log').click();
  await expect(page.getByTestId('audit-table')).toContainText(
    'Provider incident: duplicate charges.',
  );
  await expect(page.getByTestId('audit-table')).toContainText('kill_switches.set');

  // Never indexed.
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});
