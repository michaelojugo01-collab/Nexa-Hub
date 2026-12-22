import { createAdminClient, createApiClient, type AdminClient } from '@nexa/api-contract';
import { describe, expect, it } from 'vitest';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

const REASON = 'The photos match another seller’s shop and the brand logo is fake.';

function setup() {
  const backend = createMockBackend({ flagOn: (f) => f === 'physicalProducts' });
  const fetch = backend.fetch({ delayMs: 0 });
  async function as(email: string): Promise<AdminClient> {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { backend, as, user };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return (e as { code?: string }).code;
  }
}

describe('admin for physical items (R4)', () => {
  it('a counterfeit report: a moderator removes the listing and the seller gets a strike', async () => {
    const { as, user, backend } = setup();
    const chidi = await user('+2348055550000');
    const report = await chidi.createReport({ productId: 'prd_p01', reason: 'counterfeit' });

    const bisi = await as('bisi@nexahub.ng');
    const seen = (await bisi.listReports()).data.find((r) => r.id === report.id)!;
    // Support can see it but not take it down.
    expect(seen.can.remove_listing).toBe(false);
    expect(
      await code(
        bisi.resolveReport(report.id, {
          action: 'remove_listing',
          reason: REASON,
          expectedVersion: 1,
        }),
      ),
    ).toBe('FORBIDDEN_ROLE');

    const kemi = await as('kemi@nexahub.ng');
    expect((await kemi.getReport(report.id)).can.remove_listing).toBe(true);
    const done = await kemi.resolveReport(report.id, {
      action: 'remove_listing',
      reason: REASON,
      expectedVersion: 1,
    });
    expect(done).toMatchObject({ status: 'actioned', resolution: { action: 'remove_listing' } });
    const record = (await backend.products.allRecords()).find((r) => r.id === 'prd_p01')!;
    expect(record.state).toBe('unpublished');

    const sellerId = done.product!.sellerUserId;
    expect((await kemi.getUser(sellerId)).strikes).toBe(1);
  });

  it('other reasons don’t offer Remove and strike', async () => {
    const { as, user } = setup();
    const chidi = await user('+2348055550000');
    const report = await chidi.createReport({ productId: 'prd_p01', reason: 'not_as_described' });
    const kemi = await as('kemi@nexahub.ng');
    expect((await kemi.getReport(report.id)).can.remove_listing).toBe(false);
  });

  it('inventory is read only for moderation and reports viewers; finance can’t see it', async () => {
    const { as } = setup();
    const kemi = await as('kemi@nexahub.ng');
    const inv = await kemi.getProductInventory('prd_p02');
    expect(inv.items).toHaveLength(6);
    expect(inv.items.find((i) => i.variantLabel === 'L · Indigo')?.status).toBe('out_of_stock');
    expect(inv.movements.every((m) => typeof m.itemId === 'string')).toBe(true);
    expect(await code((await as('femi@nexahub.ng')).getProductInventory('prd_p02'))).toBe(
      'FORBIDDEN_ROLE',
    );
    expect(await code(kemi.getProductInventory('nope'))).toBe('NOT_FOUND');
  });
});
