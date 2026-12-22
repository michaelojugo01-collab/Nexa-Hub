import { createApiClient } from '@nexa/api-contract';
import { createMockBackend, MOCK_OTP_CODE } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel, signInAs } from '@/test/render';

const REASON = 'Asks buyers to pay outside the app.';

/** Pretend servers with every R1 flag on (tips, pay what you want, bundles). */
function r1Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

describe('reported tip messages (R1)', () => {
  it('a moderator hides a reported message; the tip itself stays', async () => {
    const backend = r1Backend();
    const { user } = await renderPanel('/moderation', { as: 'moderator', backend });
    await user.click(await screen.findByTestId('moderation-tip-messages-link'));
    const table = await screen.findByTestId('tip-messages-table');
    const hide = await within(table).findByTestId(/^tip-message-.*-hide$/);
    const id = hide.getAttribute('data-testid')!.replace(/^tip-message-|-hide$/g, '');
    const [before] = (await adminApi.listTipMessages({ status: 'open' })).data;

    await user.click(hide);
    await user.type(await screen.findByTestId('tip-message-dialog-reason'), REASON);
    await user.click(screen.getByTestId('tip-message-dialog-confirm'));

    // Gone from Waiting; listed under Hidden with who decided.
    await waitFor(() => expect(within(table).queryByTestId(`tip-message-${id}-hide`)).toBeNull());
    const hidden = await adminApi.listTipMessages({ status: 'hidden' });
    expect(hidden.data[0]).toMatchObject({ id, status: 'hidden', decision: { action: 'hide' } });
    const log = await adminApi.listAuditLog({ action: 'tip_message.hide' });
    expect(log.data[0]).toMatchObject({ reason: REASON });
    // The money is untouched: the tip order still has its amount.
    const tip = await backend.orders.tipOrder(before!.orderId);
    expect(tip).toMatchObject({ amountKobo: before!.amount.amountKobo, message: null });
  });

  it('support cannot open tip messages', async () => {
    r1Backend();
    await renderPanel('/moderation/tip-messages', { as: 'support' });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });
});

describe('ledger shows tip and bundle orders (R1)', () => {
  it('a bundle sale posting shows the order type and every item', async () => {
    const backend = r1Backend();
    const fetch = backend.fetch({ delayMs: 0 });
    const app = createApiClient({ baseUrl: 'http://mock', fetch });
    const { challengeId } = await app.requestOtp({ phone: '+2348077770000', channel: 'sms' });
    const s = await app.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    const amaka = createApiClient({
      baseUrl: 'http://mock',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    const bundle = await app.getPublicBundle('kolacreates', 'brand-in-a-box');
    const order = await amaka.createOrder(
      { type: 'bundle', bundleId: bundle.id, expectedPrice: bundle.price },
      'r1-admin-bundle-0001',
    );
    const { paymentId } = await amaka.payOrder(order.id, 'card');
    await backend.orders.simulateCheckout(paymentId, 'card_success' as never);

    await signInAs('finance');
    const [sale] = (await adminApi.ledgerEntries({ orderId: order.id, kind: 'sale' })).data;
    await renderPanel(`/ledger/${sale!.id}`, { as: 'finance', backend });
    const card = await screen.findByTestId('posting-order');
    expect(within(card).getByTestId('posting-order-type')).toHaveTextContent('Bundle order');
    expect(card).toHaveTextContent('Brand in a box');
    expect(within(card).getByTestId('posting-order-items').querySelectorAll('li')).toHaveLength(5);
  });

  it('a tip posting says it is a tip', async () => {
    r1Backend();
    await signInAs('finance');
    const tips = await adminApi.ledgerEntries({ kind: 'tip' });
    expect(tips.data.length).toBeGreaterThan(0);
    expect(tips.data[0]!.order).toMatchObject({ type: 'tip', bundle: null });
    expect(tips.data[0]!.order!.title).toMatch(/^Tip to /);
  });
});
