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

describe('tier editor (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { memberships: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('creates a tier; the minimum price is the server’s error', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/memberships');
    await fireEvent.press(await screen.findByTestId('tiers-add', {}, T));
    await screen.findByTestId('tier-editor', {}, T);

    // Missing fields are caught before sending.
    await fireEvent.press(screen.getByTestId('tier-editor-save'));
    expect(await screen.findByText('Give the tier a name.', {}, T)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('tier-editor-name-field'), 'Fan club');
    await fireEvent.changeText(screen.getByTestId('tier-editor-price-field'), '50');
    await fireEvent.press(screen.getByTestId('tier-editor-save'));
    await waitFor(
      () => expect(screen.getByTestId('tier-editor-price')).toHaveTextContent(/₦100/),
      T,
    );

    await fireEvent.changeText(screen.getByTestId('tier-editor-price-field'), '800');
    await fireEvent.changeText(screen.getByTestId('tier-editor-benefit-0'), 'Early drafts');
    await fireEvent.press(screen.getByTestId('tier-editor-save'));
    expect(await screen.findByTestId('tiers-live', {}, T)).toHaveTextContent(/Fan club/);
    expect(screen.getByTestId('tiers-live')).toHaveTextContent(/₦800/);
  });

  it('changing the price of a tier with members asks first, with the server’s words', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships');
    await fireEvent.press(await screen.findByTestId('tier-tier_fx_ad_2-edit', {}, T));
    const price = await screen.findByTestId('tier-editor-price-field', {}, T);
    await fireEvent.changeText(price, '2000');
    await fireEvent.press(screen.getByTestId('tier-editor-save'));
    await screen.findByTestId('tier-editor-impact', {}, T);
    expect(screen.getByTestId('tier-editor-impact-message')).toHaveTextContent(/keep/i);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('tier-editor-impact-confirm'));
    await waitFor(
      () => expect(screen.getByTestId('tier-tier_fx_ad_2-price')).toHaveTextContent('₦2,000'),
      T,
    );
  });
});
