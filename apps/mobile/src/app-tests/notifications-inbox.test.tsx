import type { NotificationPreferences } from '@nexa/api-contract';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { resetColdStartForTests } from '@/features/notifications/NotificationHost';
import { usePushPermission } from '@/features/notifications/push-permission';
import { api, mockNotifications, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';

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

describe('notifications (F9): inbox, settings and the bell', () => {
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

  it('the bell on Home shows the unread count and opens the inbox; Messages is for chat', async () => {
    await signInAs(ADAEZE);
    await act(async () => {
      await mockNotifications!.publishSample('usr_adaeze', 'payout_paid');
      await mockNotifications!.publishSample('usr_adaeze', 'chargeback_opened');
    });
    await openApp('/');
    await act(async () => appRouter.navigate('/'));
    expect(await find('notification-bell-badge')).toHaveTextContent('2');
    expect(screen.getByTestId('notification-bell').props.accessibilityLabel).toBe(
      '2 unread notifications',
    );
    await fireEvent.press(screen.getByTestId('notification-bell'));
    await waitLong(() => expect(screen).toHavePathname('/notifications'));
    expect(await find('notifications-screen')).toBeTruthy();
    expect(
      await screen.findAllByTestId(/^inbox-item-.*-unread$/, {}, { timeout: 10_000 }),
    ).toHaveLength(2);
    // The Messages tab no longer shows notifications.
    await act(async () => appRouter.navigate('/messages'));
    expect(await find('chats-list')).toBeTruthy();
    expect(screen.queryByTestId('inbox-list')).toBeNull();
  });

  it('batched sales show as one item; hide amounts (on by default) keeps figures off', async () => {
    await signInAs(CHIDI);
    await chidiBuys('prd_006', 250000, 'key-notif-a-012345678');
    await chidiBuys('prd_018', 180000, 'key-notif-b-012345678');
    await signInAs(AMAKA);
    await openApp('/notifications');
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
    // Updates shows for the onboarding nudges (setup reminders), so they can be turned off.
    expect(screen.getByTestId('notification-prefs-updates')).toBeTruthy();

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
