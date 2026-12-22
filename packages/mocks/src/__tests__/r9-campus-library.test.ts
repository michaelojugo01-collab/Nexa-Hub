import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { seedServiceOrders } from '../services/seed';

/** R9 Part B: campus services before and after services open, Library → Services, F11. */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const HOUR = 3_600_000;
const BRAIDS = ['adaezeprints', 'braids-on-campus'] as const;

async function setup(on = ['services']) {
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
  return { backend, flags, anon, as };
}

async function codeOf(p: Promise<unknown>) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  return e instanceof ApiError ? e.code : e;
}

describe('R9 campus services', () => {
  it('both flags off: nothing shows', async () => {
    const t = await setup([]);
    expect(await codeOf(t.anon.getPublicProduct(...BRAIDS))).toBe('NOT_FOUND');
  });

  it('student marketplace on, services off: visible, not bookable', async () => {
    const t = await setup(['studentMarketplace']);
    const p = await t.anon.getPublicProduct(...BRAIDS);
    expect(p.service!.campus).toBe(true);
    expect(p.service!.booking.open).toBe(false);
    expect(p.service!.booking.message).toMatch(/Booking opens soon/);
    // Only campus services: the general ones wait for `services`.
    expect(await codeOf(t.anon.getPublicProduct('adaezeprints', 'custom-logo-design'))).toBe(
      'NOT_FOUND',
    );
    const chidi = await t.as(CHIDI);
    const pkg = p.service!.packages[0]!;
    const buy = chidi.createServiceOrder(
      { productId: p.id, packageId: pkg.id, expectedPrice: pkg.price },
      'r9-campus-key-0001',
    );
    expect(await codeOf(buy)).toBe('SERVICES_DISABLED');
  });

  it('services on: bookable, with safety tips only when in person', async () => {
    const t = await setup(['studentMarketplace', 'services']);
    const p = await t.anon.getPublicProduct(...BRAIDS);
    expect(p.service!.booking).toEqual({ open: true, message: null });
    expect(p.service!.safetyTips.length).toBeGreaterThan(2);
    const logo = await t.anon.getPublicProduct('adaezeprints', 'custom-logo-design');
    expect(logo.service!.safetyTips).toEqual([]);
  });
});

describe('R9 Library → Services', () => {
  it('splits the buyer’s service orders into active and past', async () => {
    const t = await setup();
    await seedServiceOrders(t.backend);
    const chidi = await t.as(CHIDI);
    const ids = async (state: 'active' | 'past') =>
      (await chidi.listOrders({ type: 'service', state })).data.map((o) => o.id).sort();
    expect(await ids('active')).toEqual([
      'ord_sv_brief',
      'ord_sv_delivered',
      'ord_sv_revision',
      'ord_sv_working',
    ]);
    expect(await ids('past')).toEqual(['ord_sv_released']);
    await chidi.approveServiceOrder('ord_sv_delivered');
    expect(await ids('past')).toEqual(['ord_sv_delivered', 'ord_sv_released']);
    const all = (await chidi.listOrders({ type: 'service' })).data;
    expect(all.every((o) => o.type === 'service')).toBe(true);
    expect(await codeOf(chidi.listOrders({ state: 'past' }))).toBe('VALIDATION_ERROR');
  });
});

describe('R9 analytics: the Services section', () => {
  const RANGE = { range: '30d' } as const;
  it('counts bookings, completions and on-time deliveries; income equals the entries', async () => {
    const t = await setup();
    await seedServiceOrders(t.backend);
    const adaeze = await t.as(ADAEZE);
    const keys = ['service_income', 'bookings', 'services_completed', 'on_time_rate'];
    const read = async () => {
      const s = await adaeze.getAnalyticsSummary(keys, RANGE);
      return Object.fromEntries(s.metrics.map((m) => [m.key, m.value]));
    };
    const ids = (await t.backend.services.devOrders()).map((o) => o.orderId);
    const gross = async () => {
      let total = 0;
      for (const id of ids)
        for (const e of await t.backend.earnings.entriesForOrder(id)) total += e.grossKobo;
      return total;
    };
    const before = await read();
    expect(before.bookings).toBe(5);
    expect(before.services_completed).toBe(1);
    expect(before.on_time_rate).toBe(100);
    expect(before.service_income).toBe(await gross());
    await adaeze.declineServiceOrder('ord_sv_brief', { reason: 'too_busy' });
    const after = await read();
    expect(after.service_income).toBe(await gross());
    expect(after.service_income!).toBeLessThan(before.service_income!);
  });
});
