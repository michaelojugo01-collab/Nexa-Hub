import { onlineManager } from '@tanstack/react-query';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

/**
 * Audit B-01 and B-02: the phone itself says it is offline (the query library's own signal), not
 * the mock's "every request fails" switch. Screens must say so, and a tap must not send later.
 */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp() {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
}

const elapse = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));
const go = (url: string) => act(async () => appRouter.push(url as never));
const setOnline = (online: boolean) => act(async () => onlineManager.setOnline(online));

describe('the phone is offline', () => {
  beforeEach(async () => {
    onlineManager.setOnline(true);
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
    await signInAs(CHIDI);
  });

  afterEach(async () => {
    await act(async () => onlineManager.setOnline(true));
  });

  it('a screen says it is offline at once, and loads when the phone is back', async () => {
    await openApp();
    await elapse(500);
    await setOnline(false);
    await go('/orders');
    await elapse(300);
    expect(screen.queryByTestId('orders-loading')).toBeNull();
    expect(screen.getByText(/offline/i)).toBeTruthy();

    await setOnline(true);
    expect(await screen.findByTestId('order-row-ord_fx_c_inside', {}, T)).toBeTruthy();
  });

  it('saved data stays on screen while offline', async () => {
    await openApp();
    await go('/orders');
    await screen.findByTestId('order-row-ord_fx_c_inside', {}, T);
    await go('/library');
    await setOnline(false);
    await queryClient.invalidateQueries({ queryKey: ['orders'], refetchType: 'none' });
    await go('/orders');
    await elapse(300);
    expect(screen.getByTestId('order-row-ord_fx_c_inside')).toBeTruthy();
  });

  it('a change made offline is refused with a message and never sent later', async () => {
    await openApp();
    await go('/account/privacy');
    const toggle = await screen.findByTestId('privacy-read-receipts', {}, T);
    expect((await api.getChatSettings()).readReceipts).toBe(true);
    await setOnline(false);
    await fireEvent(toggle, 'valueChange', false);
    await elapse(300);
    expect(useToastStore.getState().current?.message).toMatch(/connection|offline/i);

    await setOnline(true);
    await elapse(2000);
    expect((await api.getChatSettings()).readReceipts).toBe(true);
  });
});
