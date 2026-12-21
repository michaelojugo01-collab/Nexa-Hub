import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('report a physical listing: own product (R4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('physicalProducts', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('the seller sees no Report button on their own listing', async () => {
    await signInAs(ADAEZE);
    await openApp('/product/adaezeprints/ankara-tote-bag');
    expect(await screen.findByTestId('physical-view-own', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('physical-view-report')).toBeNull();
  });
});
