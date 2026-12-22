import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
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

describe('physical product for buyers (R4)', () => {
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

  it('variants show the server’s price and stock words; a sold-out pairing offers Notify me', async () => {
    await signInAs(CHIDI);
    await openApp('/product/adaezeprints/adire-wrap-dress');
    expect(await screen.findByTestId('physical-view', {}, T)).toBeTruthy();
    expect(screen.getByTestId('physical-view-gallery-dots')).toBeTruthy();
    expect(screen.getByTestId('physical-view-price')).toHaveTextContent(/From.*₦18,000/);
    expect(screen.getByTestId('physical-view-delivery')).toHaveTextContent(/Lagos/);
    expect(screen.getByTestId('physical-view-order-later')).toBeTruthy();
    expect(screen.queryByTestId('product-view-buy')).toBeNull();

    await fireEvent.press(screen.getByTestId('physical-view-choice-size-m'));
    await fireEvent.press(screen.getByTestId('physical-view-choice-colour-rust'));
    expect(screen.getByTestId('physical-view-availability')).toHaveTextContent(/Only 2 left/);
    expect(screen.getByTestId('physical-view-price')).not.toHaveTextContent(/From/);

    await fireEvent.press(screen.getByTestId('physical-view-choice-size-l'));
    await fireEvent.press(screen.getByTestId('physical-view-choice-colour-indigo'));
    expect(screen.getByTestId('physical-view-availability')).toHaveTextContent(/Sold out/);
    expect(screen.getByTestId('physical-view-price')).toHaveTextContent('₦19,500');

    await fireEvent.press(screen.getByTestId('physical-view-notify'));
    await elapse(100);
    expect(await screen.findByTestId('physical-view-alert-on', {}, T)).toBeTruthy();
    const product = await api.getPublicProduct('adaezeprints', 'adire-wrap-dress');
    expect(product.physical?.restockAlert).toBe(true);
  });

  it('a guest on a sold-out item: Notify me asks for an account first', async () => {
    await openApp('/product/adaezeprints/leather-slippers-handmade');
    expect(await screen.findByTestId('physical-view', {}, T)).toBeTruthy();
    expect(screen.getByTestId('physical-view-availability')).toHaveTextContent(/Sold out/);
    await fireEvent.press(screen.getByTestId('physical-view-notify'));
    expect(await screen.findByTestId('sign-up-prompt', {}, T)).toHaveTextContent(/back in stock/);
  });
});
