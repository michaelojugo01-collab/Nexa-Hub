import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

/** R1: each flag shows only its own feature on the store page (and none with all off). */
const T = { timeout: 10_000 };

async function storePage(flags: Record<string, boolean>) {
  useFlagOverrides.setState({ overrides: flags });
  await signInAs('+2348055550000'); // Chidi
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push('/store/adaezeprints' as never));
  await screen.findByTestId('store-header', {}, T);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  return {
    tip: !!screen.queryByTestId('store-tip'),
    bundles: !!screen.queryByTestId('store-bundles'),
    pwyw: screen.queryAllByText(/Pay what you want · from/).length > 0,
  };
}

describe('R1 flags on the store page', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
  });
  afterEach(() => useFlagOverrides.setState({ overrides: {} }));

  it.each([
    ['all off', {}, { tip: false, bundles: false, pwyw: false }],
    ['tips only', { tips: true }, { tip: true, bundles: false, pwyw: false }],
    [
      'pay what you want only',
      { payWhatYouWant: true },
      { tip: false, bundles: false, pwyw: true },
    ],
    ['bundles only', { bundles: true }, { tip: false, bundles: true, pwyw: false }],
  ])('%s', async (_name, flags, expected) => {
    expect(await storePage(flags)).toEqual(expected);
  });
});
