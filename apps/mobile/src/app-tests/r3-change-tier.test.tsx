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

const AMAKA = '+2348077770000';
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

async function pay() {
  const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
  await elapse(600);
  await fireEvent.press(outcome);
}

describe('change tier (R3-4)', () => {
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

  it('upgrade: the server’s charge is paid now; downgrade waits for the renewal', async () => {
    await signInAs(AMAKA);
    await openApp('/store/adaezeprints');
    await fireEvent.press(
      await screen.findByTestId('store-memberships-tier-tier_fx_ad_2-join', {}, T),
    );
    await screen.findByTestId('join-sheet-pay', {}, T);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('join-sheet-pay'));
    await pay();
    await fireEvent.press(await screen.findByTestId('membership-success-manage', {}, T));

    // Upgrade to VIP: the server works out what to pay now.
    await fireEvent.press(await screen.findByTestId('manage-change-tier', {}, T));
    await fireEvent.press(await screen.findByTestId('change-tier-tier-tier_fx_ad_3', {}, T));
    expect(await screen.findByTestId('change-tier-message', {}, T)).toHaveTextContent(/.+/);
    const confirm = screen.getByTestId('change-tier-confirm');
    expect(confirm).toHaveTextContent(/Pay ₦[\d,]+ and upgrade/);
    await elapse(600);
    await fireEvent.press(confirm);
    await pay();
    expect(await screen.findByTestId('membership-success', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('membership-success-manage'));
    await waitFor(() => expect(screen.getByTestId('manage-tier')).toHaveTextContent(/VIP/), T);

    // Downgrade to Supporter: nothing to pay, it starts at the next renewal.
    await fireEvent.press(screen.getByTestId('manage-change-tier'));
    await fireEvent.press(await screen.findByTestId('change-tier-tier-tier_fx_ad_1', {}, T));
    const down = await screen.findByTestId('change-tier-confirm', {}, T);
    expect(down).toHaveTextContent('Confirm change');
    await elapse(600);
    await fireEvent.press(down);
    expect(await screen.findByTestId('manage-pending-change', {}, T)).toHaveTextContent(
      /Supporter/,
    );
    expect(screen.getByTestId('manage-tier')).toHaveTextContent(/VIP/);
  });
});
