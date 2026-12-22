import { describe, expect, it } from 'vitest';

import { createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { seedServiceOrders } from '../services/seed';

/** R9 with R12 and R11: money in escrow is not a completed sale anywhere. */
const ID = 'ord_sv_delivered';

async function setup() {
  const on = ['services', 'earnerLevels', 'reviews'];
  const backend = createMockBackend({ flagOn: (f) => on.includes(f) });
  const fetch = backend.fetch();
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  const { challengeId } = await anon.requestOtp({ phone: '+2348055550000', channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  await seedServiceOrders(backend);
  const chidi = createApiClient({
    baseUrl: 'https://t',
    fetch,
    auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
  });
  const fact = async () =>
    (await backend.earnings.volumeFacts()).find((f) => f.orderId === ID && f.grossKobo > 0)!;
  return { backend, chidi, fact };
}

describe('service orders and Earner levels', () => {
  it('counts a service only once its money leaves escrow, and never lets it be reviewed before', async () => {
    const t = await setup();
    expect((await t.fact()).completedAt).toBeNull();
    expect(await t.chidi.getReviewEligibility(ID)).toMatchObject({
      allowed: false,
      code: 'ORDER_NOT_COMPLETED',
    });
    await t.chidi.approveServiceOrder(ID);
    expect(await t.fact()).toMatchObject({ grossKobo: 1_500_000, undoneAt: null });
    expect((await t.fact()).completedAt).not.toBeNull();
  });

  it('a refund from escrow never counts, not even for a moment', async () => {
    const t = await setup();
    // A clock that moves between any two reads, as a real one can.
    const real = t.backend.earnings.now.bind(t.backend.earnings);
    let ms = 0;
    t.backend.earnings.now = () => real() + ms++;
    await t.backend.earnings.refundService(ID);
    const f = await t.fact();
    expect(f.undoneAt).not.toBeNull();
    // Earner skips an order undone at or before the moment it completed.
    if (f.completedAt !== null) expect(f.undoneAt!).toBeLessThanOrEqual(f.completedAt);
  });
});
