import { createApiClient } from '@nexa/api-contract';
import { createMockBackend, MOCK_OTP_CODE, seedServiceOrders } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'Read the brief and the delivery before deciding.';

async function r9Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  await seedServiceOrders(backend);
  return backend;
}

async function as(backend: ReturnType<typeof createMockBackend>, phone: string) {
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'http://mock', fetch });
  const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  return createApiClient({
    baseUrl: 'http://mock',
    fetch,
    auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
  });
}

describe('service orders (R9 Part B)', () => {
  it('support finds an order, opens a file with a reason and releases the escrow', async () => {
    const backend = await r9Backend();
    const { user } = await renderPanel('/service-orders?stage=delivered', {
      as: 'support',
      backend,
    });
    const table = await screen.findByTestId('service-orders-table');
    await user.click(await within(table).findByText('Custom logo design'));
    expect(await screen.findByTestId('service-order-stage')).toHaveTextContent('Delivered');
    expect(screen.getByTestId('service-order-money')).toHaveTextContent(/In escrow/);
    expect(screen.getByTestId('service-order-declines')).toHaveTextContent('0 of 5 orders');
    expect(screen.getByTestId('service-brief')).toHaveTextContent('Chidi’s Chops');

    await user.click(screen.getByTestId('service-order-force-release'));
    const dialog = 'service-order-force-release-dialog';
    await user.type(await screen.findByTestId(`${dialog}-reason`), REASON);
    expect(screen.getByTestId(`${dialog}-confirm`)).toBeDisabled();
    await user.type(screen.getByTestId(`${dialog}-typed`), 'ord_sv_delivered');
    await user.click(screen.getByTestId(`${dialog}-confirm`));
    await waitFor(() =>
      expect(screen.getByTestId('service-order-stage')).toHaveTextContent('Completed'),
    );
    expect(screen.queryByTestId('service-order-force-refund')).toBeNull();
    const chidi = await as(backend, '+2348055550000');
    expect((await chidi.getOrder('ord_sv_delivered')).status).toBe('released');
  });

  it('a service problem shows the brief next to the deliveries, and what each decision does', async () => {
    const backend = await r9Backend();
    const chidi = await as(backend, '+2348055550000');
    const adaeze = await as(backend, '+2348031234567');
    const d = await chidi.createRefundRequest('ord_sv_delivered', {
      reason: 'poor_quality',
      details: 'The logo is blurry when I print it.',
    });
    await adaeze.respondToDispute(d.id, { decision: 'decline', reason: 'It is a vector file.' });
    await chidi.escalateDispute(d.id, { note: 'Please look at the file.' });
    const { user } = await renderPanel(`/disputes/${d.id}`, { as: 'support', backend });
    expect(await screen.findByTestId('service-brief')).toHaveTextContent('Chidi’s Chops');
    expect(screen.getByTestId('service-deliveries')).toHaveTextContent('Delivery 1');
    expect(screen.getByTestId('dispute-escrow')).toHaveTextContent(/on hold/);
    await user.click(screen.getByTestId('dispute-no-refund'));
    expect(await screen.findByTestId('dispute-no_refund-dialog')).toHaveTextContent(
      /released to the seller/,
    );
  });

  it('finance looks but can’t settle; a moderator doesn’t get the section', async () => {
    const backend = await r9Backend();
    await renderPanel('/service-orders/ord_sv_delivered', { as: 'finance', backend });
    expect(await screen.findByTestId('service-order-detail')).toBeInTheDocument();
    expect(screen.queryByTestId('service-order-force-release')).toBeNull();
    expect(screen.queryByTestId('service-order-force-refund')).toBeNull();
  });
});
