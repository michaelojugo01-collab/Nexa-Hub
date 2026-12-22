import { describe, expect, it } from 'vitest';

import { createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { platformFeeKobo } from '../orders/fees';

/**
 * R1 inside Onboarding's guidance (merge, 2026-12-11): explainers and optional checklist items
 * exist only while their release flag is on, and the optional items never count as progress.
 */
const AMAKA = '+2348077770000'; // seller, no sales: the checklist shows

function setup(on: string[]) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
  const fetch = backend.fetch({ delayMs: 0 });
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
  return { anon, as, flags };
}

const R1_ITEMS = ['tips', 'pay_what_you_want', 'bundles'];
const R1_EXPLAINERS = ['pay_what_you_want', 'bundles', 'tips_and_fees'];

describe('R1 guidance', () => {
  it('flags off: no R1 explainers and no R1 checklist items', async () => {
    const { anon, as } = setup([]);
    const doc = await anon.getExplainers();
    expect(doc.explainers.map((e) => e.id)).not.toEqual(expect.arrayContaining(['bundles']));
    for (const id of R1_EXPLAINERS) expect(doc.explainers.some((e) => e.id === id)).toBe(false);
    const checklist = (await (await as(AMAKA)).getOnboarding()).checklist!;
    expect(checklist.items.some((i) => R1_ITEMS.includes(i.id))).toBe(false);
  });

  it('flags on: optional items appear and progress stays the same', async () => {
    const off = setup([]);
    const before = (await (await off.as(AMAKA)).getOnboarding()).checklist!;
    const { as } = setup(['tips', 'payWhatYouWant', 'bundles']);
    const after = (await (await as(AMAKA)).getOnboarding()).checklist!;
    const optional = after.items.filter((i) => i.optional);
    expect(optional.map((i) => i.id)).toEqual(R1_ITEMS);
    expect(after.progressLabel).toBe(before.progressLabel);
    expect(after.progressPercent).toBe(before.progressPercent);
    expect(after.leftLabel).toBe(before.leftLabel);
  });

  it('each flag adds only its own explainer, with the server’s fee in the example', async () => {
    const { anon } = setup(['payWhatYouWant']);
    const doc = await anon.getExplainers();
    const ids = doc.explainers.map((e) => e.id);
    expect(ids).toContain('pay_what_you_want');
    expect(ids).not.toContain('bundles');
    expect(ids).not.toContain('tips_and_fees');
    const pwyw = doc.explainers.find((e) => e.id === 'pay_what_you_want')!;
    const fee = platformFeeKobo(150_000) / 100;
    expect(pwyw.paragraphs.join(' ')).toContain(`our fee is ₦${fee}`);
    expect(doc.version).toMatch(/\+pay_what_you_want$/);
  });

  it('the tips item ticks itself once the seller switches tips on', async () => {
    const { as } = setup(['tips']);
    const amaka = await as(AMAKA);
    const item = () =>
      amaka.getOnboarding().then((o) => o.checklist!.items.find((i) => i.id === 'tips')!);
    await amaka.updateMyTipSettings({ enabled: false });
    expect((await item()).done).toBe(false);
    await amaka.updateMyTipSettings({ enabled: true });
    expect((await item()).done).toBe(true);
  });
});
