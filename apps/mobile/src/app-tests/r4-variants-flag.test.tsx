import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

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

describe('variant editor entry and flag (R4)', () => {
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

  it('flag off: the variants screen says physical items are not available', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p02/variants');
    expect(await screen.findByTestId('variants-unavailable-empty', {}, T)).toBeTruthy();
  });

  it('details step: a product with variants shows the summary, no single stock, and opens the editor', async () => {
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p02?step=details');
    expect(await screen.findByTestId('physical-options-summary', {}, T)).toHaveTextContent(
      /6 options set up/,
    );
    expect(screen.queryByTestId('physical-stock')).toBeNull();
    await fireEvent.press(screen.getByTestId('physical-options-edit'));
    expect(await screen.findByTestId('variant-editor', {}, T)).toBeTruthy();
  });
});
