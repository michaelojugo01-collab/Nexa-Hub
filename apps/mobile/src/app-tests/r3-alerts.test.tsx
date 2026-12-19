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
jest.setTimeout(90_000);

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

describe('past-due banners (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetOpenOrders();
    resetBuyAttempts();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('flag off: no membership banner on Home', async () => {
    await signInAs(CHIDI);
    await openApp('/');
    await screen.findByTestId('home-search', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('home-membership-alerts')).toBeNull();
  });

  it('Home: the failed renewal is one tap from paying', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(CHIDI);
    await openApp('/');
    const card = await screen.findByTestId('home-membership-alerts-sub_fx_chidi_ad', {}, T);
    expect(card).toHaveTextContent(/Adaeze/);
    expect(screen.getByTestId('home-membership-alerts-sub_fx_chidi_ad-pay-by')).toHaveTextContent(
      /Pay by/,
    );

    await fireEvent.press(screen.getByTestId('home-membership-alerts-sub_fx_chidi_ad-action'));
    const pay = await screen.findByTestId('home-membership-alerts-pay-pay', {}, T);
    await elapse(600);
    await fireEvent.press(pay);
    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);
    expect(await screen.findByTestId('membership-success', {}, T)).toBeTruthy();

    // Back Home: the banner is gone (the server has no alert any more).
    await act(async () => appRouter.replace('/' as never));
    await screen.findByTestId('home-search', {}, T);
    await elapse(500);
    await waitFor(
      () => expect(screen.queryByTestId('home-membership-alerts-sub_fx_chidi_ad')).toBeNull(),
      T,
    );
  });

  it('the creator page shows the same banner for that creator only', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(CHIDI);
    await openApp('/store/adaezeprints');
    expect(
      await screen.findByTestId('store-memberships-alert-sub_fx_chidi_ad', {}, T),
    ).toBeTruthy();
    expect(screen.getByTestId('store-memberships-mine-status')).toHaveTextContent(/Payment needed/);
    // A member in grace keeps access: no Join buttons.
    expect(screen.queryByTestId('store-memberships-tier-tier_fx_ad_1-join')).toBeNull();
  });
});
