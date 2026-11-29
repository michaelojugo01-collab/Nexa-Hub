import type { NotificationPreferences } from '@nexa/api-contract';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Linking, Platform } from 'react-native';

import { NotificationLogScreen } from '@/features/dev/NotificationLogScreen';
import { resetColdStartForTests } from '@/features/notifications/NotificationHost';
import { maybeAskForPush, usePushPermission } from '@/features/notifications/push-permission';
import { api, mockNotifications, mockOrders, mockServer } from '@/lib/api/client';
import { logout } from '@/lib/auth/session';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';

type NotificationsMock = {
  state: {
    status: 'undetermined' | 'granted' | 'denied';
    canAskAgain: boolean;
    requestResult: 'granted' | 'denied';
    requests: number;
    scheduled: { content: Record<string, unknown> }[];
    shown: unknown[];
    channels: Map<string, Record<string, unknown>>;
  };
  tap: (content: Record<string, unknown>) => void;
  openedFrom: (content: Record<string, unknown>) => void;
  rotateToken: (token: string) => void;
};
const native = () =>
  (jest.requireMock('expo-notifications') as { __notifications: NotificationsMock })
    .__notifications;

async function openApp(url = '/') {
  const rendered = await renderRouter('./src/app', { initialUrl: url });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  // Let the notification host start (channels, permission, registration, cold-start tap).
  await act(async () => {
    await jest.advanceTimersByTimeAsync(800);
  });
  return rendered;
}

const waitLong = (fn: () => unknown) => waitFor(fn as () => void, { timeout: 10_000 });

async function find(id: string) {
  return screen.findByTestId(id, {}, { timeout: 10_000 });
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Chidi buys the Shea guide through the mock checkout (as the API, not the UI). */
async function chidiBuys(productId = 'prd_006', kobo = 250000, key = 'key-notif-0123456789') {
  const order = await api.createOrder(
    { productId, expectedPrice: { amountKobo: kobo, currency: 'NGN' } },
    key,
  );
  const { paymentId } = await api.payOrder(order.id, 'card');
  await mockOrders!.simulateCheckout(paymentId, 'card_success');
  return order;
}

async function allow() {
  native().state.status = 'granted';
  native().state.canAskAgain = false;
}

describe('notifications (F9)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetColdStartForTests();
    usePushPermission.setState({ moment: null, status: 'unknown' });
  });

  afterEach(async () => {
    await act(async () => {});
    jest.restoreAllMocks();
  });

  it('the Dev notification log shows every event and its channels', async () => {
    await signInAs(ADAEZE);
    const r = await renderWithProviders(<NotificationLogScreen />, { queryClient });
    await fireEvent.press(
      await r.findByTestId('dev-notification-send-all', {}, { timeout: 10_000 }),
    );
    expect(await r.findByTestId('dev-log-sale-in_app', {}, { timeout: 10_000 })).toHaveTextContent(
      'in_app: sent (always on)',
    );
    expect(r.getByTestId('dev-log-sale-sms')).toHaveTextContent(/not a channel/);
    expect(r.getByTestId('dev-log-payout_paid-sms')).toHaveTextContent('sms: sent (always on)');
    expect(r.getByTestId('dev-log-tip_received-push')).toHaveTextContent(/module flag off/);
    expect(r.getByTestId('dev-log-sale-push')).toHaveTextContent(/no device registered/);
  });

  it('never asks on first launch; asks after the first purchase, and the OS prompt only follows a yes', async () => {
    await signInAs(CHIDI);
    await openApp();
    await find('home-screen');
    await elapse(1000);
    expect(screen.queryByTestId('push-soft-ask-yes')).toBeNull();
    expect(native().state.requests).toBe(0);
    // Android channels exist before any prompt (Android 13+ needs one). iOS has none.
    expect([...native().state.channels.keys()].sort()).toEqual(
      Platform.OS === 'ios'
        ? []
        : ['disputes', 'orders', 'payouts', 'sales', 'security', 'updates'],
    );

    const order = await chidiBuys();
    await act(async () => appRouter.push(`/orders/${order.id}/status`));
    expect(await find('order-success')).toBeTruthy();
    expect(
      await screen.findByText('Know when your order is ready', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    expect(native().state.requests).toBe(0);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('push-soft-ask-yes'));
    await waitLong(() => expect(native().state.requests).toBe(1));
    // Registered with the server once allowed.
    await waitLong(async () =>
      expect(await mockNotifications!.devicesOf('usr_chidi')).toHaveLength(1),
    );
  });

  it('after the first sale: the seller’s card; "Not now" means no OS prompt and no repeat soon', async () => {
    await signInAs(CHIDI);
    await chidiBuys(); // a first sale for Amaka
    await signInAs(AMAKA);
    await openApp('/seller/earnings');
    await fireEvent.press(await find('earnings-first-sale-dismiss'));
    expect(
      await screen.findByText('Know the moment you make a sale', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    await elapse(600);
    await fireEvent.press(screen.getByTestId('push-soft-ask-no'));
    expect(native().state.requests).toBe(0);
    await act(async () => {
      await maybeAskForPush('first_sale');
    });
    expect(usePushPermission.getState().moment).toBeNull(); // within 30 days: not again
  });

  it('denied → never prompted again, and Preferences offers the system settings', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    native().state.requestResult = 'denied';
    await signInAs(CHIDI);
    await openApp();
    await act(async () => {
      await maybeAskForPush('first_purchase');
    });
    await elapse(600);
    await fireEvent.press(await find('push-soft-ask-yes'));
    await waitLong(() => expect(native().state.requests).toBe(1));
    expect(await mockNotifications!.devicesOf('usr_chidi')).toHaveLength(0);
    await act(async () => {
      await maybeAskForPush('first_purchase');
    });
    expect(usePushPermission.getState().moment).toBeNull();
    expect(native().state.requests).toBe(1);
    await act(async () => appRouter.push('/account/notifications'));
    await fireEvent.press(await find('notification-prefs-open-settings'));
    expect(openSettings).toHaveBeenCalled();
  });

  it('the token is registered, re-registered when it changes, and removed on logout', async () => {
    await allow();
    await signInAs(CHIDI);
    await openApp();
    await waitLong(async () =>
      expect(await mockNotifications!.devicesOf('usr_chidi')).toHaveLength(1),
    );
    await act(async () => native().rotateToken('ExponentPushToken[jest-device-2]'));
    await waitLong(async () => {
      const devices = await mockNotifications!.devicesOf('usr_chidi');
      expect(devices.map((d) => d.token)).toEqual(['ExponentPushToken[jest-device-2]']);
    });
    await act(async () => {
      await logout();
    });
    expect(await mockNotifications!.devicesOf('usr_chidi')).toHaveLength(0);
    // The next person on this phone doesn't get Chidi's alerts.
    const id = await mockNotifications!.publishSample('usr_chidi', 'order_paid');
    const push = (await mockNotifications!.deliveryLog()).find(
      (r) => r.publishId === id && r.channel === 'push',
    );
    expect(push).toMatchObject({ result: 'skipped', reason: 'no_device' });
  });

  it.each([
    ['order', 'ord_fx_c_inside', CHIDI, '/orders/ord_fx_c_inside'],
    ['dispute', 'dsp_fx_waiting', CHIDI, '/disputes/dsp_fx_waiting'],
    ['library', 'ent_c05', CHIDI, '/library/ent_c05'],
    ['store', 'adaezeprints', CHIDI, '/store/adaezeprints'],
    ['earnings', null, ADAEZE, '/seller/earnings'],
    ['payout', 'PAYOUT', ADAEZE, '/seller/payout-history/PAYOUT'],
    ['sale', 'SALE', ADAEZE, '/seller/earnings/SALE'],
    ['mystery', 'x', CHIDI, '/messages'],
  ] as const)(
    'a tap on a %s notification opens the right screen: closed, background and open',
    async (type, rawId, phone, rawPath) => {
      await allow();
      await signInAs(phone);
      let id: string | null = rawId;
      let path: string = rawPath;
      if (rawId === 'PAYOUT') id = (await api.listPayouts()).data[0]!.id;
      if (rawId === 'SALE') id = (await api.listEarningsTransactions({ type: 'sale' })).data[0]!.id;
      path = path.replace('PAYOUT', id ?? '').replace('SALE', id ?? '');
      const content = { title: 'T', body: 'B', data: { target: { type, id } } };

      // 1. The app was closed: opened from the notification.
      native().openedFrom(content);
      await openApp();
      await waitLong(() => expect(screen).toHavePathname(path));

      // 2. In the background (or open): the user taps it.
      await act(async () => appRouter.navigate('/'));
      await waitLong(() => expect(screen).toHavePathname('/'));
      await act(async () => native().tap(content));
      await waitLong(() => expect(screen).toHavePathname(path));

      // 3. While the app is open: a toast instead of a system banner; tapping it opens it.
      await act(async () => appRouter.navigate('/'));
      await waitLong(() => expect(screen).toHavePathname('/'));
      const Notifications = jest.requireMock('expo-notifications') as {
        scheduleNotificationAsync: (r: unknown) => Promise<string>;
      };
      await act(async () => {
        await Notifications.scheduleNotificationAsync({ content, trigger: null });
      });
      expect(native().state.shown).toHaveLength(0); // no system banner while open
      await waitLong(() => expect(useToastStore.getState().current?.message).toBe('T — B'));
      await fireEvent.press(await find('toast'));
      await waitLong(() => expect(screen).toHavePathname(path));
    },
  );

  it('a real event becomes a local push for this phone, and the inbox, badge and mark-all agree', async () => {
    await allow();
    await signInAs(ADAEZE);
    await openApp('/messages');
    await waitLong(async () =>
      expect(await mockNotifications!.devicesOf('usr_adaeze')).toHaveLength(1),
    );
    expect(await find('inbox-empty')).toHaveTextContent(
      /We’ll let you know when something happens/,
    );
    await act(async () => {
      await api.respondToDispute('dsp_fx_waiting', { decision: 'approve' }); // a refund: buyer + seller
      await mockNotifications!.publishSample('usr_adaeze', 'payout_paid');
      await mockNotifications!.publishSample('usr_adaeze', 'chargeback_opened');
    });
    await waitLong(() => expect(native().state.scheduled.length).toBeGreaterThanOrEqual(3));
    expect(
      native().state.scheduled.every((s) => (s.content.data as { target?: unknown }).target),
    ).toBe(true);
    await waitLong(async () => expect((await api.getUnreadNotificationCount()).count).toBe(3));
    expect(await find('inbox-day-today')).toBeTruthy();
    const dots = await screen.findAllByTestId(/^inbox-item-.*-unread$/, {}, { timeout: 10_000 });
    expect(dots).toHaveLength(3);
    await fireEvent.press(screen.getByTestId('inbox-mark-all'));
    await waitLong(() => expect(screen.queryAllByTestId(/^inbox-item-.*-unread$/)).toHaveLength(0));
    expect((await api.getUnreadNotificationCount()).count).toBe(0);
    expect(screen.queryByTestId('inbox-mark-all')).toBeNull();
  });

  it('batched sales show as one item; hide amounts (on by default) keeps figures off', async () => {
    await signInAs(CHIDI);
    await chidiBuys('prd_006', 250000, 'key-notif-a-012345678');
    await chidiBuys('prd_018', 180000, 'key-notif-b-012345678');
    await signInAs(AMAKA);
    await openApp('/messages');
    const titles = await screen.findAllByTestId(
      /^inbox-item-[^-]+-title$/,
      {},
      { timeout: 10_000 },
    );
    expect(titles).toHaveLength(1);
    expect(titles[0]).toHaveTextContent('2 sales today');
    const body = screen.getAllByTestId(/^inbox-item-[^-]+-body$/)[0]!;
    expect(body).not.toHaveTextContent(/₦\s?\d/);

    // Hide amounts off (Preferences) → the next sale shows the server's figures.
    await act(async () => appRouter.push('/account/notifications'));
    await fireEvent(await find('notification-prefs-hide-amounts'), 'valueChange', false);
    await waitLong(async () =>
      expect((await api.getNotificationPreferences()).hideAmounts).toBe(false),
    );
    await act(async () => {
      await mockNotifications!.publishSample('usr_amaka', 'payout_paid');
    });
    const inbox = await api.listNotifications();
    expect(inbox.data[0]!.body).toMatch(/₦12,500 is on its way/);
  });

  it('preferences: locked ones show a lock and why; a failed change springs back', async () => {
    await signInAs(ADAEZE);
    await openApp('/account/notifications');
    expect(await find('notification-prefs-security-sms-locked')).toBeTruthy();
    expect(screen.queryByTestId('notification-prefs-security-sms')).toBeNull();
    expect(screen.getAllByTestId('notification-prefs-security-reason')[0]).toHaveTextContent(
      'Security alerts are always on.',
    );
    expect(screen.getByTestId('notification-prefs-payouts-sms-locked')).toBeTruthy();
    expect(screen.getByTestId('notification-prefs-orders-email-locked')).toBeTruthy();
    expect(screen.queryByTestId('notification-prefs-sales-sms')).toBeNull(); // SMS only for security and payouts
    expect(screen.queryByTestId('notification-prefs-updates')).toBeNull(); // release modules off

    // Opt out of sale pushes: saved, and the worker skips it.
    await fireEvent(screen.getByTestId('notification-prefs-sales-push'), 'valueChange', false);
    await waitLong(async () => {
      const p = await api.getNotificationPreferences();
      expect(
        p.categories
          .find((c) => c.category === 'sales')!
          .channels.find((c) => c.channel === 'push')!.enabled,
      ).toBe(false);
    });
    const id = await mockNotifications!.publishSample('usr_adaeze', 'sale');
    const rows = (await mockNotifications!.deliveryLog()).filter((r) => r.publishId === id);
    expect(rows.find((r) => r.channel === 'push')).toMatchObject({
      result: 'skipped',
      reason: 'opted_out',
    });

    // Offline: the switch moves, then springs back with a toast.
    useMockControl.setState({ offline: true });
    await fireEvent(screen.getByTestId('notification-prefs-disputes-push'), 'valueChange', false);
    await waitLong(() =>
      expect(useToastStore.getState().current?.message).toMatch(/Couldn’t save/),
    );
    const back = queryClient.getQueryData<NotificationPreferences>(queryKeys.notificationPrefs)!;
    expect(
      back.categories
        .find((c) => c.category === 'disputes')!
        .channels.find((c) => c.channel === 'push')!.enabled,
    ).toBe(true);
    useMockControl.setState({ offline: false });
    // And the server refuses a locked one even if asked directly.
    await expect(
      api.updateNotificationPreferences({
        changes: [{ category: 'security', channel: 'sms', enabled: false }],
      }),
    ).rejects.toMatchObject({ code: 'PREFERENCE_LOCKED' });
  });
});
