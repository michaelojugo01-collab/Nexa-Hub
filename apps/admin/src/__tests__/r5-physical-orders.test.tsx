import { createApiClient } from '@nexa/api-contract';
import { createMockBackend, MOCK_OTP_CODE, seedPhysicalOrders } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'Checked the tracking and both sides’ notes: it never arrived.';

async function r5Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  await seedPhysicalOrders(backend);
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

describe('physical orders (R5 Part B)', () => {
  it('support finds the order that needs Nexa and refunds the buyer in full (reason, typed number)', async () => {
    const backend = await r5Backend();
    const chidi = await as(backend, '+2348055550000');
    await chidi.reportPhysicalProblem('ord_px_dispatched', {
      kind: 'not_received',
      note: 'The rider never came. Call me on 0805 555 0000.',
    });

    const { user } = await renderPanel('/physical-orders?needsNexa=true', {
      as: 'support',
      backend,
    });
    const table = await screen.findByTestId('physical-orders-table');
    await waitFor(() =>
      expect(within(table).getAllByTestId('physical-needs-nexa')).toHaveLength(1),
    );
    await user.click(within(table).getByText(/NXH-P/));

    expect(await screen.findByTestId('physical-order-problem')).toHaveTextContent('Not received');
    // First name only: never the buyer's address or phone.
    expect(screen.getByTestId('physical-order-detail')).not.toHaveTextContent('Adeola Odeku');
    expect(screen.getByTestId('physical-order-release')).toHaveTextContent(/Held while/);
    await user.click(screen.getByTestId('physical-order-refund'));
    await user.type(await screen.findByTestId('physical-order-refund-dialog-reason'), REASON);
    const number = screen.getByTestId('physical-order-number').textContent ?? '';
    expect(number).toMatch(/^NXH-P-/);
    await user.type(screen.getByTestId('physical-order-refund-dialog-typed'), number);
    await user.click(screen.getByTestId('physical-order-refund-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('physical-order-release')).toHaveTextContent(/refund/i),
    );
    expect(screen.queryByTestId('physical-order-refund')).toBeNull();
    expect((await chidi.getOrder('ord_px_dispatched')).status).toBe('refunded');

    // The couriers and the WhatsApp log sit on the list page.
    await user.click(screen.getByTestId('nav-physical_orders'));
    expect(await screen.findByTestId('courier-mock')).toHaveTextContent('Mock Express');
    expect(await screen.findByTestId('whatsapp-log')).toBeInTheDocument();
  });

  it('finance sees orders but can’t decide', async () => {
    const backend = await r5Backend();
    await renderPanel('/physical-orders/ord_px_delivered', { as: 'finance', backend });
    expect(await screen.findByTestId('physical-order-detail')).toBeInTheDocument();
    expect(screen.queryByTestId('physical-order-refund')).toBeNull();
    expect(screen.queryByTestId('physical-order-force-confirm')).toBeNull();
  });

  it('a moderator doesn’t get the section', async () => {
    const backend = await r5Backend();
    await renderPanel('/', { as: 'moderator', backend });
    expect(await screen.findByTestId('sidebar')).toBeInTheDocument();
    expect(screen.queryByTestId('nav-physical_orders')).toBeNull();
  });
});
