import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { parseSearchParams, toApiQuery, toRouteParams } from '@/features/search/search-params';
import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { clearHomeCache } from '@/lib/home-cache';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

describe('physical items in discovery (R4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    clearHomeCache();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('search filters live in the route and go to the server as asked', () => {
    const { filters } = parseSearchParams({
      q: 'bag',
      pkind: 'physical',
      instock: '1',
      area: 'lagos',
    });
    expect(filters).toMatchObject({
      productKind: 'physical',
      inStock: true,
      deliveryArea: 'lagos',
    });
    expect(toRouteParams(filters)).toMatchObject({
      pkind: 'physical',
      instock: '1',
      area: 'lagos',
    });
    expect(toApiQuery(filters)).toMatchObject({
      productKind: 'physical',
      inStock: true,
      deliveryArea: 'lagos',
    });
    expect(parseSearchParams({ pkind: 'cars' }).filters.productKind).toBeUndefined();
  });

  it('Home shows the server’s physical sections with its stock words and From prices', async () => {
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    await signInAs(CHIDI);
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    const rail = await screen.findByTestId('home-rail-sec_physical_new', {}, T);
    expect(rail).toBeTruthy();
    // The dress has different prices per size (From) and the fabric is low (server's words).
    expect(screen.getByTestId('home-rail-sec_physical_new-item-prd_p02-from')).toHaveTextContent(
      /From/,
    );
    expect(screen.getByTestId('home-rail-sec_physical_new-item-prd_p03-stock')).toHaveTextContent(
      /left/,
    );
    // Sold out items aren't in the server's Home sections.
    expect(screen.queryByTestId('home-rail-sec_physical_new-item-prd_p04')).toBeNull();
  });
});
