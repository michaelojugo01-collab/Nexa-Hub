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

describe('Library Subscriptions and Pay now (R3)', () => {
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

  it('a failed renewal shows in the Library and is fixed with Pay now', async () => {
    await signInAs(CHIDI);
    await openApp('/library');
    await fireEvent.press(await screen.findByTestId('library-tab-subscriptions', {}, T));
    const row = await screen.findByTestId('subscription-row-sub_fx_chidi_ad', {}, T);
    expect(screen.getByTestId('subscription-row-sub_fx_chidi_ad-status')).toHaveTextContent(
      'Payment needed',
    );
    expect(screen.getByTestId('subscription-row-sub_fx_chidi_ad-notice')).toHaveTextContent(/.+/);
    expect(screen.getByTestId('subscription-row-sub_fx_chidi_ss-status')).toHaveTextContent(
      'Active',
    );

    await fireEvent.press(row);
    const notice = await screen.findByTestId('manage-notice', {}, T);
    expect(notice).toHaveTextContent(/.+/);
    expect(screen.getByTestId('manage-pay-by')).toBeTruthy();
    // One tap: the primary action is the server's (Pay now).
    await fireEvent.press(screen.getByTestId('manage-action-pay_now'));
    const pay = await screen.findByTestId('pay-now-pay', {}, T);
    await elapse(600);
    expect(screen.getByTestId('pay-now-price')).toHaveTextContent('₦1,500');
    await fireEvent.press(pay);

    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);
    expect(await screen.findByTestId('membership-success', {}, T)).toHaveTextContent(/carries on/);
    await fireEvent.press(screen.getByTestId('membership-success-manage'));
    await waitFor(() => expect(screen.getByTestId('manage-status')).toHaveTextContent(/Active/), T);
    expect(screen.queryByTestId('manage-action-pay_now')).toBeNull();
  });
});
