import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { resetOpenOrders } from '@/features/checkout/open-orders';
import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('lapse and re-join (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetOpenOrders();
    resetBuyAttempts();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { memberships: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('grace ends (Dev settings): access ends, Re-join brings it back', async () => {
    await signInAs(CHIDI);
    await openApp('/dev/settings');
    const endGrace = await screen.findByTestId('dev-membership-sub_fx_chidi_ad-end-grace', {}, T);
    await fireEvent.press(endGrace);
    await waitFor(
      () =>
        expect(screen.getByTestId('dev-membership-sub_fx_chidi_ad')).toHaveTextContent(/lapsed/),
      T,
    );

    await act(async () => appRouter.push('/memberships/sub_fx_chidi_ad' as never));
    await waitFor(() => expect(screen.getByTestId('manage-status')).toHaveTextContent(/Ended/), T);
    expect(screen.getByTestId('manage-notice')).toHaveTextContent(/Re-join any time/);
    expect(screen.queryByTestId('manage-cancel')).toBeNull();

    // The one action is Re-join: the creator page, where Join is back.
    await fireEvent.press(screen.getByTestId('manage-action-rejoin'));
    const join = await screen.findByTestId('store-memberships-tier-tier_fx_ad_2-join', {}, T);
    expect(screen.getByTestId('store-memberships-mine-status')).toHaveTextContent(/Ended/);
    await fireEvent.press(join);
    await screen.findByTestId('join-sheet-pay', {}, T);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('join-sheet-method-card'));
    await fireEvent.press(screen.getByTestId('join-sheet-pay'));
    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);
    await fireEvent.press(await screen.findByTestId('membership-success-manage', {}, T));
    await waitFor(() => expect(screen.getByTestId('manage-status')).toHaveTextContent(/Active/), T);
    expect(screen.getByTestId('manage-rejoined')).toBeTruthy();
  });
});
