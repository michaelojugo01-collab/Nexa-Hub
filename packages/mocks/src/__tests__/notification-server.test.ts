/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createApiClient,
  NOTIFICATION_CATALOGUE,
  type NotificationChannel,
  type NotificationEvent,
} from '@nexa/api-contract';

import { MockAuthServer } from '../auth/server';
import { MockDisputeServer } from '../disputes/server';
import { MockEarningsServer } from '../earnings/server';
import { MOCK_OTP_CODE } from '../fixtures';
import { MockLibraryServer } from '../library/server';
import { createMockFetch } from '../mock-fetch';
import { MockNotificationServer, type MockPush } from '../notifications/server';
import { MockOrderServer } from '../orders/server';
import { memoryPersistence } from '../persistence';
import { MockProductServer } from '../products/server';
import { MockStoreServer } from '../stores/server';

/**
 * F9 mock worker: every catalogue event reaches the right channels, opt-outs are skipped,
 * locked channels can't be turned off, sales are batched, amounts can be hidden.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const TOKEN = 'ExponentPushToken[test-device-1]';
const ALL: NotificationChannel[] = ['push', 'in_app', 'email', 'sms'];

function setup(flags: string[] = []) {
  let now = Date.parse('2026-11-29T09:00:00Z');
  const clock = () => now;
  const p = () => memoryPersistence();
  const auth = new MockAuthServer({ persistence: p(), accessTokenTtlSec: 1e9, now: clock });
  const stores = new MockStoreServer({ auth, persistence: p(), now: clock });
  const products = new MockProductServer({ auth, stores, persistence: p(), now: clock });
  const library = new MockLibraryServer({ auth, stores, products, persistence: p(), now: clock });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: p(),
    now: clock,
  });
  const earnings = new MockEarningsServer({ auth, stores, orders, persistence: p(), now: clock });
  const disputes = new MockDisputeServer({
    auth,
    stores,
    orders,
    library,
    earnings,
    persistence: p(),
  });
  const notifications = new MockNotificationServer({
    auth,
    orders,
    earnings,
    disputes,
    persistence: p(),
    now: clock,
    flagOn: (f) => flags.includes(f),
  });
  const pushes: MockPush[] = [];
  notifications.onPush((x) => pushes.push(x));
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    earnings,
    disputes,
    notifications,
  });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string, deviceId = 'd') {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId });
    const api = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    return Object.assign(api, { userId: s.user.id });
  }
  return {
    as,
    notifications,
    orders,
    earnings,
    disputes,
    pushes,
    tick: (ms: number) => (now += ms),
  };
}

async function code(promise: Promise<unknown>) {
  try {
    await promise;
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

async function logFor(n: MockNotificationServer, publishId: string) {
  const rows = (await n.deliveryLog()).filter((r) => r.publishId === publishId);
  return Object.fromEntries(rows.map((r) => [r.channel, r.result === 'sent' ? 'sent' : r.reason]));
}

describe('mock notification worker', () => {
  it('the contract’s catalogue and NOTIFICATION_CATALOGUE agree', () => {
    const yaml = readFileSync(
      fileURLToPath(new URL('../../../api-contract/openapi.yaml', import.meta.url)),
      'utf8',
    );
    const block = yaml.slice(yaml.indexOf('x-catalogue:'), yaml.indexOf('NotificationTarget:'));
    const rows = [
      ...block.matchAll(
        /^\s+(\w+): \{ category: (\w+), channels: \[([^\]]*)\], locked: \[([^\]]*)\], module: (\w+)(?:, flag: (\w+))? \}$/gm,
      ),
    ];
    const list = (s: string) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    expect(rows).toHaveLength(Object.keys(NOTIFICATION_CATALOGUE).length);
    for (const [, event, category, channels, locked, module, flag] of rows) {
      const e = NOTIFICATION_CATALOGUE[event as NotificationEvent];
      expect({
        event,
        category,
        channels: list(channels!),
        locked: list(locked!),
        module,
        flag,
      }).toEqual({
        event,
        category: e.category,
        channels: e.channels,
        locked: e.locked,
        module: e.module,
        flag: e.flag,
      });
    }
  });

  it('every catalogue event reaches exactly its channels; flagged modules stay off', async () => {
    const { as, notifications } = setup();
    const me = await as(ADAEZE);
    await me.registerDevice({ expoPushToken: TOKEN, platform: 'android', appVersion: '1.0.0' });
    for (const [event, entry] of Object.entries(NOTIFICATION_CATALOGUE)) {
      const id = await notifications.publishSample(me.userId, event as NotificationEvent);
      const got = await logFor(notifications, id);
      const expected = Object.fromEntries(
        ALL.map((ch) => {
          if (!entry.channels.includes(ch)) return [ch, 'not_allowed'];
          if (entry.flag) return [ch, 'flag_off'];
          if (entry.locked.includes(ch)) return [ch, 'sent'];
          // Email is off by default for sales and updates (proposal).
          if (ch === 'email' && entry.category === 'sales') return [ch, 'opted_out'];
          return [ch, 'sent'];
        }),
      );
      expect({ event, got }).toEqual({ event, got: expected });
    }
    // With the release flags on, they are delivered too.
    const on = setup(['tips', 'referrals', 'memberships', 'reviews', 'earnerLevels']);
    const u = await on.as(ADAEZE);
    for (const event of ['tip_received', 'drop', 'review', 'level_up', 'renewal'] as const) {
      const id = await on.notifications.publishSample(u.userId, event);
      expect((await logFor(on.notifications, id)).in_app).toBe('sent');
    }
  });

  it('real flows publish: purchase, sale, payout, bank change, refund, new-phone sign-in', async () => {
    const { as, notifications, orders, earnings, disputes } = setup();
    const chidi = await as(CHIDI);
    const order = await chidi.createOrder(
      { productId: 'prd_006', expectedPrice: { amountKobo: 250000, currency: 'NGN' } },
      'key-0123456789abcdef',
    );
    const { paymentId } = await chidi.payOrder(order.id, 'card');
    await orders.simulateCheckout(paymentId, 'card_success');
    expect((await chidi.listNotifications()).data[0]).toMatchObject({
      event: 'order_paid',
      target: { type: 'order', id: order.id },
    });
    const amaka = await as(AMAKA);
    expect((await amaka.listNotifications()).data[0]).toMatchObject({
      event: 'sale',
      target: { type: 'sale' },
    });

    const adaeze = await as(ADAEZE);
    await earnings.advanceDays(0);
    await earnings.runPayout('usr_adaeze', 'failed_twice_frozen');
    await disputes.adminDecide('dsp_fx_review', 'refund', 'Broken videos.');
    const events = (await adaeze.listNotifications({ limit: 50 })).data.map((n) => n.event);
    expect(events).toEqual(expect.arrayContaining(['payout_failed', 'refund_completed']));
    expect((await chidi.listNotifications()).data.map((n) => n.event)).toContain(
      'refund_completed',
    );

    await as(CHIDI, 'another-phone');
    expect((await chidi.listNotifications()).data[0]!.event).toBe('security_new_sign_in');
    const log = await notifications.deliveryLog();
    const sms = log.find((r) => r.event === 'security_new_sign_in' && r.channel === 'sms');
    expect(sms).toMatchObject({ result: 'sent', reason: 'mandatory' });
  });

  it('opt-outs are skipped; locked channels can’t be turned off', async () => {
    const { as, notifications } = setup();
    const me = await as(ADAEZE);
    await me.registerDevice({ expoPushToken: TOKEN, platform: 'ios', appVersion: '1.0.0' });
    const prefs = await me.getNotificationPreferences();
    expect(prefs.categories.map((c) => c.category)).toEqual([
      'sales',
      'orders',
      'payouts',
      'disputes',
      'security',
      'updates',
      'messages',
    ]); // "updates" shows for the onboarding nudges (its release-module events stay hidden)
    const security = prefs.categories.find((c) => c.category === 'security')!;
    expect(security.channels.find((c) => c.channel === 'sms')).toMatchObject({
      locked: true,
      lockReason: 'Security alerts are always on.',
    });
    expect(
      prefs.categories.find((c) => c.category === 'sales')!.channels.map((c) => c.channel),
    ).toEqual(['push', 'in_app', 'email']); // no SMS for sales

    for (const [category, channel] of [
      ['security', 'sms'],
      ['payouts', 'sms'],
      ['payouts', 'in_app'],
      ['orders', 'email'],
      ['sales', 'in_app'],
    ] as const) {
      expect(
        await code(
          me.updateNotificationPreferences({ changes: [{ category, channel, enabled: false }] }),
        ),
      ).toBe('PREFERENCE_LOCKED');
    }
    expect(
      await code(
        me.updateNotificationPreferences({
          changes: [{ category: 'sales', channel: 'sms', enabled: true }],
        }),
      ),
    ).toBe('VALIDATION_ERROR');

    await me.updateNotificationPreferences({
      changes: [{ category: 'payouts', channel: 'push', enabled: false }],
    });
    const id = await notifications.publishSample(me.userId, 'payout_paid');
    expect(await logFor(notifications, id)).toEqual({
      in_app: 'sent',
      push: 'opted_out',
      email: 'sent',
      sms: 'sent',
    });
  });

  it('batches sales into one item with the server’s total; hide amounts removes figures', async () => {
    const { as, orders, tick } = setup();
    const chidi = await as(CHIDI);
    const amaka = await as(AMAKA);
    await amaka.updateNotificationPreferences({ hideAmounts: false });
    const buy = async (productId: string, kobo: number, key: string) => {
      const o = await chidi.createOrder(
        { productId, expectedPrice: { amountKobo: kobo, currency: 'NGN' } },
        key,
      );
      const { paymentId } = await chidi.payOrder(o.id, 'card');
      await orders.simulateCheckout(paymentId, 'card_success');
      return o;
    };
    const a = await buy('prd_006', 250000, 'key-a-0123456789abc');
    tick(30 * 60_000);
    const b = await buy('prd_018', 180000, 'key-b-0123456789abc');
    tick(30 * 60_000);
    const c = await buy('prd_024', 120000, 'key-c-0123456789abc');
    const sales = (await amaka.listNotifications()).data.filter((n) => n.event === 'sale');
    expect(sales).toHaveLength(1);
    const total = a.sellerNet.amountKobo + b.sellerNet.amountKobo + c.sellerNet.amountKobo;
    expect(sales[0]).toMatchObject({
      title: '3 sales today',
      groupCount: 3,
      target: { type: 'earnings', id: null },
      read: false,
    });
    expect(sales[0]!.body).toBe(
      `₦${(total / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })} so far today.`,
    );

    // Hidden (the default): no figures anywhere in the text.
    await amaka.updateNotificationPreferences({ hideAmounts: true });
    tick(4 * 3_600_000); // a new batch
    await buy('prd_012', 200000, 'key-d-0123456789abc');
    const latest = (await amaka.listNotifications()).data[0]!;
    expect(`${latest.title} ${latest.body}`).not.toMatch(/₦\s?\d/);
    expect(latest.groupCount).toBe(1);
  });

  it('devices: invalid token refused, one phone one person, removal stops pushes', async () => {
    const { as, notifications, pushes } = setup();
    const chidi = await as(CHIDI);
    expect(
      await code(
        chidi.registerDevice({ expoPushToken: 'nope', platform: 'android', appVersion: '1' }),
      ),
    ).toBe('DEVICE_TOKEN_INVALID');
    const d = await chidi.registerDevice({
      expoPushToken: TOKEN,
      platform: 'android',
      appVersion: '1',
    });
    await notifications.publishSample(chidi.userId, 'order_paid');
    expect(pushes.at(-1)).toMatchObject({ userId: 'usr_chidi', title: 'Your purchase is ready' });
    // Adaeze signs in on the same phone: the token moves to her.
    const adaeze = await as(ADAEZE);
    await adaeze.registerDevice({ expoPushToken: TOKEN, platform: 'android', appVersion: '1' });
    expect(await notifications.devicesOf('usr_chidi')).toHaveLength(0);
    await adaeze.removeDevice(d.id);
    const id = await notifications.publishSample(adaeze.userId, 'payout_paid');
    expect((await logFor(notifications, id)).push).toBe('no_device');
  });

  it('unread count, mark one and mark all stay in sync', async () => {
    const { as, notifications } = setup();
    const me = await as(ADAEZE);
    for (const e of ['payout_paid', 'refund_requested', 'chargeback_opened'] as const) {
      await notifications.publishSample(me.userId, e);
    }
    expect((await me.getUnreadNotificationCount()).count).toBe(3);
    const first = (await me.listNotifications()).data[0]!;
    expect((await me.markNotificationRead(first.id)).count).toBe(2);
    expect((await me.markAllNotificationsRead()).count).toBe(0);
    expect((await me.listNotifications()).data.every((n) => n.read)).toBe(true);
    const chidi = await as(CHIDI);
    expect(await code(chidi.markNotificationRead(first.id))).toBe('NOT_FOUND');
  });
});
