import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => ({
  config: { ...require('@/test/mock-config').config, mockCatalogueSize: 200 },
}));
jest.setTimeout(60_000);

const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

async function open(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

describe('Leaderboards (R10)', () => {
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

  it('shows the server’s rows, changes and badges, and the seller’s rank with opt-out', async () => {
    useFlagOverrides.getState().setOverride('leaderboards', true);
    await signInAs(ADAEZE);
    const page = await api.listTopCreators({ period: 'week' });
    expect(page.data.length).toBeGreaterThan(0);
    await open('/discover/leaderboards');
    const top = page.data[0]!;
    const row = await screen.findByTestId(`leaderboard-row-${top.store.slug}`, {}, T);
    expect(screen.getByTestId(`leaderboard-row-${top.store.slug}-rank`)).toHaveTextContent(
      String(top.rank),
    );
    // The change in the server's words, read out with the row.
    expect(row.props.accessibilityLabel).toContain(top.change.label);
    if (top.badge) expect(row.props.accessibilityLabel).toContain(top.badge.label);
    expect(row.props.accessibilityLabel).not.toMatch(/₦|kobo/);
    expect(screen.getByTestId('leaderboard-me-message')).toHaveTextContent(page.me!.message);

    // Opt out: the server confirms, and the store leaves the list.
    await fireEvent(screen.getByTestId('leaderboard-opt-out'), 'onValueChange', false);
    await waitFor(async () =>
      expect((await api.listTopCreators({ period: 'week' })).me?.optedOut).toBe(true),
    );
    const hidden = await api.listTopCreators({ period: 'week' });
    await waitFor(
      () =>
        expect(screen.getByTestId('leaderboard-me-message')).toHaveTextContent(hidden.me!.message),
      T,
    );
    expect(screen.queryByTestId('leaderboard-row-adaezeprints')).toBeNull();
  });

  it('asks the server again for another period and category (never re-ranks)', async () => {
    useFlagOverrides.getState().setOverride('leaderboards', true);
    await signInAs(ADAEZE);
    const spy = jest.spyOn(api, 'listProductLeaderboard');
    await open('/discover/leaderboards');
    await screen.findByTestId('leaderboard-tab', {}, T);
    await fireEvent.press(screen.getByTestId('leaderboard-tab-products'));
    await fireEvent.press(screen.getByTestId('leaderboard-period-month'));
    await fireEvent.press(await screen.findByTestId('leaderboard-category-fashion', {}, T));
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(
        expect.objectContaining({ period: 'month', category: 'fashion' }),
        expect.anything(),
      ),
    );
    spy.mockRestore();
  });
});
