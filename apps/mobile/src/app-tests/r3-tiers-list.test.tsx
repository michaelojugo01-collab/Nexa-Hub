import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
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

describe('creator tiers (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('flag off: the screen says memberships are not available', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships');
    expect(await screen.findByTestId('tiers-unavailable-empty', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('tiers-add')).toBeNull();
  });

  it('lists the server’s tiers, reorders and archives with a confirm', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(ADAEZE);
    await openApp('/seller/memberships');
    expect(await screen.findByTestId('tier-tier_fx_ad_1', {}, T)).toHaveTextContent(/Supporter/);
    expect(screen.getByTestId('tier-tier_fx_ad_2-price')).toHaveTextContent('₦1,500');
    expect(screen.getByTestId('tiers-limit')).toHaveTextContent(/.+/);

    // Move Standard up: the server's order comes back.
    await fireEvent.press(screen.getByTestId('tier-tier_fx_ad_2-up'));
    await waitFor(() => {
      const page = queryClient.getQueryData<{ data: { id: string }[] }>(queryKeys.myTiers);
      expect(page?.data.map((t) => t.id).slice(0, 2)).toEqual(['tier_fx_ad_2', 'tier_fx_ad_1']);
    }, T);

    await fireEvent.press(screen.getByTestId('tier-tier_fx_ad_3-archive'));
    await screen.findByTestId('tiers-archive-sheet', {}, T);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('tiers-archive-confirm'));
    await elapse(500);
    expect(await screen.findByTestId('tiers-archived', {}, T)).toHaveTextContent(/VIP/);
  });

  it('a creator with no tiers sees the empty state and the Add button', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(AMAKA);
    await openApp('/seller/memberships');
    expect(await screen.findByTestId('tiers-empty', {}, T)).toBeTruthy();
    expect(screen.getByTestId('tiers-add')).toBeTruthy();
  });
});
