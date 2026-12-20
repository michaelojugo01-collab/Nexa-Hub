import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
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

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('variant editor (R4)', () => {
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

  it('shows every pairing with its stock, adds a choice and saves to the server', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p02/variants');
    expect(await screen.findByTestId('variant-editor', {}, T)).toBeTruthy();
    expect(screen.getByTestId('variants-rows')).toHaveTextContent(/6 pairings/);
    expect(screen.getByTestId('variants-row-m-rust-stock-field').props.value).toBe('2');
    expect(screen.getByTestId('variants-row-l-indigo-price-field').props.value).toBe('19,500');

    await fireEvent.changeText(screen.getByTestId('variants-row-l-indigo-stock-field'), '5');
    await fireEvent.changeText(screen.getByTestId('variants-option-0-add-field'), 'XL');
    await fireEvent.press(screen.getByTestId('variants-option-0-add-button'));
    expect(screen.getByTestId('variants-rows')).toHaveTextContent(/8 pairings/);
    await fireEvent.changeText(screen.getByTestId('variants-row-xl-rust-stock-field'), '1');

    await fireEvent.press(screen.getByTestId('variants-save'));
    await elapse(100);
    await waitFor(async () => {
      const saved = await api.getOwnProduct('prd_p02');
      expect(saved.physical?.variants).toHaveLength(8);
      const byLabel = Object.fromEntries(saved.physical!.variants.map((v) => [v.label, v]));
      expect(byLabel['L · Indigo']?.stock).toBe(5);
      expect(byLabel['XL · Rust']?.stock).toBe(1);
      expect(byLabel['XL · Indigo']?.stock).toBe(0);
      // An empty price means the item's price (null), never worked out here.
      expect(byLabel['XL · Rust']?.price).toBeNull();
      expect(byLabel['L · Indigo']?.price?.amountKobo).toBe(1_950_000);
    }, T);
  });

  it('another device saved first: the server refuses and the editor offers Reload', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p02/variants');
    expect(await screen.findByTestId('variant-editor', {}, T)).toBeTruthy();

    const current = await api.getOwnProduct('prd_p02');
    await api.setProductVariants('prd_p02', {
      expectedVersion: current.physical!.version,
      options: current.physical!.options,
      variants: current.physical!.variants.map((v) => ({
        id: v.id,
        options: v.options,
        price: v.price,
        stock: v.stock + 1,
      })),
    });

    await fireEvent.changeText(screen.getByTestId('variants-row-s-indigo-stock-field'), '9');
    await fireEvent.press(screen.getByTestId('variants-save'));
    expect(await screen.findByTestId('variants-notice', {}, T)).toHaveTextContent(/another device/);
    await fireEvent.press(screen.getByTestId('variants-reload'));
    await elapse(100);
    await waitFor(() => expect(screen.queryByTestId('variants-notice')).toBeNull(), T);
  });
});
