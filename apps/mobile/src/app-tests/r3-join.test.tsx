import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { isFixtureOrderId } from '@nexa/mocks';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { resetOpenOrders } from '@/features/checkout/open-orders';
import { mockEarnings, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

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

describe('joining a membership (R3)', () => {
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

  it('flag off: no Membership section on the creator page', async () => {
    await signInAs(AMAKA);
    await openApp('/store/adaezeprints');
    await screen.findByTestId('store-header', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('store-memberships')).toBeNull();
  });

  it('a fan joins through the normal checkout; it posts to earnings like any order', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(AMAKA);
    await openApp('/store/adaezeprints');
    const section = await screen.findByTestId('store-memberships', {}, T);
    expect(section).toHaveTextContent(/Supporter/);
    expect(screen.getByTestId('store-memberships-tier-tier_fx_ad_1-price')).toHaveTextContent(
      '₦500',
    );

    await fireEvent.press(screen.getByTestId('store-memberships-tier-tier_fx_ad_1-join'));
    await screen.findByTestId('join-sheet-pay', {}, T);
    await elapse(600);
    expect(screen.getByTestId('join-sheet-price')).toHaveTextContent('₦500');
    await fireEvent.press(screen.getByTestId('join-sheet-method-card'));
    await fireEvent.press(screen.getByTestId('join-sheet-pay'));

    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);
    expect(await screen.findByTestId('membership-success', {}, T)).toHaveTextContent(
      /Supporter member of/,
    );

    const orders = (await mockOrders!.allOrders()).filter((o) => !isFixtureOrderId(o.id));
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      type: 'subscription',
      status: 'fulfilled',
      priceKobo: 50_000,
    });
    const entries = await mockEarnings!.entriesForOrder(orders[0]!.id);
    expect(entries.map((e) => e.type)).toEqual(['subscription']);

    await fireEvent.press(screen.getByTestId('membership-success-manage'));
    expect(await screen.findByTestId('manage-status', {}, T)).toHaveTextContent(/Active/);
    expect(screen.getByTestId('manage-next-renewal')).toBeTruthy();
  });
});
