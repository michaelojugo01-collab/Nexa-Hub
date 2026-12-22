import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { hrefFor } from '@/features/notifications/targets';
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

describe('inventory flag and links (R4)', () => {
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

  it('low and out of stock notifications open the stock row (or the list)', () => {
    expect(hrefFor({ type: 'inventory', id: 'prd_p03' })).toBe('/seller/inventory/prd_p03');
    expect(hrefFor({ type: 'inventory', id: null })).toBe('/seller/inventory');
  });

  it('flag off: Inventory says physical items are not available', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/inventory');
    expect(await screen.findByTestId('inventory-unavailable', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('inventory-filters')).toBeNull();
  });
});
