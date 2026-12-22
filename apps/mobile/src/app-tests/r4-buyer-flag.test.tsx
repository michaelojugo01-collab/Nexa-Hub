import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { hrefFor } from '@/features/notifications/targets';
import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const T = { timeout: 10_000 };

describe('physical product flag and links (R4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('back in stock opens the product page', () => {
    expect(hrefFor({ type: 'product', id: 'adaezeprints/leather-slippers-handmade' })).toBe(
      '/product/adaezeprints/leather-slippers-handmade',
    );
    expect(hrefFor({ type: 'product', id: 'nothing' })).toBe('/notifications');
  });

  it('flag off: a physical product is not found', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push('/product/adaezeprints/ankara-tote-bag' as never));
    expect(await screen.findByTestId('product-not-found', {}, T)).toBeTruthy();
  });
});
