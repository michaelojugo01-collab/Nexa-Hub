import { createApiClient } from '@nexa/api-contract';
import { createMockBackend, MOCK_OTP_CODE } from '@nexa/mocks';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'The brand logo is fake and the photos are from another shop.';

function r4Backend() {
  const backend = createMockBackend({ flagOn: (f) => f === 'physicalProducts' });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

async function buyer(backend: ReturnType<typeof createMockBackend>) {
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'http://mock', fetch });
  const { challengeId } = await anon.requestOtp({ phone: '+2348055550000', channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  return createApiClient({
    baseUrl: 'http://mock',
    fetch,
    auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
  });
}

describe('physical items in the panel (R4)', () => {
  it('a counterfeit report shows the stock (read only); Remove and strike takes it down', async () => {
    const backend = r4Backend();
    const chidi = await buyer(backend);
    const report = await chidi.createReport({ productId: 'prd_p02', reason: 'counterfeit' });

    const { user } = await renderPanel(`/reports/${report.id}`, { as: 'moderator', backend });
    expect(await screen.findByTestId('product-inventory')).toHaveTextContent(/Stock \(read only\)/);
    expect(screen.getByTestId('product-inventory')).toHaveTextContent('L · Indigo');
    // No way to change stock from the panel.
    expect(screen.getByTestId('product-inventory').querySelector('button, input')).toBeNull();

    await user.click(screen.getByTestId('report-remove_listing'));
    await user.type(await screen.findByTestId('report-remove_listing-dialog-reason'), REASON);
    await user.click(screen.getByTestId('report-remove_listing-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('report-status')).toHaveTextContent('Action taken'),
    );
    expect(screen.getByTestId('report-product')).toHaveTextContent(/unpublished/);
  });

  it('a digital product’s report shows no stock panel', async () => {
    const backend = r4Backend();
    const chidi = await buyer(backend);
    const digital = (await backend.products.allRecords()).find(
      (p) => p.storeSlug === 'adaezeprints' && p.state === 'live' && p.contentMode !== 'PHYSICAL',
    )!;
    const report = await chidi.createReport({ productId: digital.id, reason: 'copied' });
    await renderPanel(`/reports/${report.id}`, { as: 'moderator', backend });
    expect(await screen.findByTestId('report-detail')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('product-inventory')).toBeNull();
    expect(screen.queryByTestId('report-remove_listing')).toBeNull();
  });
});
