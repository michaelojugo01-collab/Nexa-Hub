import { describe, expect, it } from 'vitest';

import { createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { CARD_RETRY_DAYS, GRACE_DAYS } from '../memberships/rules';

/**
 * R3 Part B: teaching text and the setup checklist follow the `memberships` flag (no trace
 * while it is off), and the numbers in the text are the server's own rules.
 */
const TUNDE = '+2348066660000'; // seller (Study Smart) with a live tier, no payouts yet
const AMAKA = '+2348077770000'; // seller with no tiers

function setup(on: string[]) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
  const fetch = backend.fetch();
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { anon, as };
}

const R3_EXPLAINERS = ['membership_renewals', 'grace_period', 'drip_content'];

describe('memberships explainers and checklist (R3)', () => {
  it('flag off: no membership explainers and no checklist item', async () => {
    const { anon, as } = setup([]);
    const ids = (await anon.getExplainers()).explainers.map((e) => e.id);
    for (const id of R3_EXPLAINERS) expect(ids).not.toContain(id);
    const items = (await (await as(TUNDE)).getOnboarding()).checklist?.items ?? [];
    expect(items.some((i) => i.id === 'membership_tier')).toBe(false);
  });

  it('flag on: the explainers carry the server’s grace and retry days', async () => {
    const { anon } = setup(['memberships']);
    const list = (await anon.getExplainers()).explainers;
    for (const id of R3_EXPLAINERS) expect(list.map((e) => e.id)).toContain(id);
    const grace = list.find((e) => e.id === 'grace_period')!.paragraphs.join(' ');
    expect(grace).toContain(`${GRACE_DAYS} days`);
    const renewals = list.find((e) => e.id === 'membership_renewals')!.paragraphs.join(' ');
    for (const d of CARD_RETRY_DAYS) expect(renewals).toContain(`day ${d}`);
  });

  it('flag on: an optional checklist item, done once there is a live tier; never counted', async () => {
    const { as } = setup(['memberships']);
    const tunde = (await (await as(TUNDE)).getOnboarding()).checklist!;
    expect(tunde.items.find((i) => i.id === 'membership_tier')).toMatchObject({
      done: true,
      optional: true,
    });
    const amaka = (await (await as(AMAKA)).getOnboarding()).checklist!;
    expect(amaka.items.find((i) => i.id === 'membership_tier')).toMatchObject({ done: false });
    const without = setup([]);
    const before = (await (await without.as(AMAKA)).getOnboarding()).checklist!;
    expect(amaka.progressLabel).toBe(before.progressLabel);
  });
});
