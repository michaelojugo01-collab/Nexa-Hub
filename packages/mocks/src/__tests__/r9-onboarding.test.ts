import { describe, expect, it } from 'vitest';

import { createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { seedServiceOrders } from '../services/seed';

/** R9: teaching text, the setup item, the Services tab and signed files follow `services`. */
const AMAKA = '+2348077770000'; // seller, no services
const CHIDI = '+2348055550000';

function setup(on: string[]) {
  const backend = createMockBackend({ flagOn: (f) => on.includes(f) });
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
  return { backend, anon, as };
}

const IDS = ['service_escrow', 'service_approval', 'service_revisions'] as const;

describe('services in onboarding and stores (R9)', () => {
  it('flag off: no explainers, no setup item, nothing in the Services tab', async () => {
    const { anon, as } = setup([]);
    const ids = (await anon.getExplainers()).explainers.map((e) => e.id);
    for (const id of IDS) expect(ids).not.toContain(id);
    const items = (await (await as(AMAKA)).getOnboarding()).checklist?.items ?? [];
    expect(items.some((i) => i.id === 'first_service')).toBe(false);
    const page = await anon.listProducts({ storeSlug: 'adaezeprints', kind: 'service' });
    expect(page.data).toEqual([]);
  });

  it('flag on: the server’s own numbers, an optional item, and only services in the tab', async () => {
    const { anon, as } = setup(['services']);
    const list = (await anon.getExplainers()).explainers;
    const text = (id: string) => list.find((e) => e.id === id)!.paragraphs.join(' ');
    expect(text('service_escrow')).toMatch(/^Your money is held until you approve the work\./);
    expect(text('service_approval')).toContain('72 hours');
    expect(text('service_revisions')).toContain('3 days');
    const checklist = (await (await as(AMAKA)).getOnboarding()).checklist!;
    expect(checklist.items.find((i) => i.id === 'first_service')).toMatchObject({
      done: false,
      optional: true,
    });
    const page = await anon.listProducts({ storeSlug: 'adaezeprints', kind: 'service' });
    expect(page.data.length).toBeGreaterThan(0);
    expect(page.data.every((p) => p.kind === 'service')).toBe(true);
  });

  it('a signed file link opens until it expires, then never', async () => {
    const { backend, as } = setup(['services']);
    await seedServiceOrders(backend);
    const chidi = await as(CHIDI);
    const order = await chidi.getOrder('ord_sv_delivered');
    const file = order.service!.deliveries[0]!.files[0]!;
    const { url } = await chidi.getServiceFileAccess(order.id, file.id);
    expect(await backend.services.openSignedUrl(url)).toMatchObject({
      fileName: file.fileName,
    });
    await backend.earnings.advanceTime(11 * 60_000);
    expect(await backend.services.openSignedUrl(url)).toBeNull();
  });
});
