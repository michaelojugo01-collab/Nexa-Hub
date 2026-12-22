import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const DAYO = '+2348099990000';
const TEMI = '+2348081110000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

describe('under-18 payouts (R7-1)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { studentMarketplace: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('Earnings and payout setup explain what is needed, with no form to fill', async () => {
    await signInAs(DAYO);
    await openApp('/seller/earnings');
    expect(await screen.findByTestId('earnings-payout-guard', {}, T)).toHaveTextContent(
      /your earnings are safe.*A parent or guardian verifies their identity/s,
    );
    await act(async () => appRouter.push('/seller/bank-account'));
    expect(await screen.findByTestId('bank-payout-guard', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('bank-start')).toBeNull();
  });

  it('never asks an under-18 seller to verify their identity', async () => {
    await signInAs(DAYO);
    await openApp('/seller/earnings');
    await screen.findByTestId('earnings-payout-guard', {}, T);
    expect(screen.queryByTestId('earnings-tier')).toBeNull();
    await act(async () => appRouter.push('/profile'));
    await screen.findByTestId('profile-student-verification', {}, T);
    await waitFor(() => expect(screen.queryByTestId('profile-verification')).toBeNull(), T);
  });

  it('an adult student still sees the identity check', async () => {
    await signInAs(TEMI);
    await openApp('/profile');
    expect(await screen.findByTestId('profile-verification', {}, T)).toBeTruthy();
  });

  it('leaves no campus trace in Profile or payouts while the flag is off', async () => {
    useFlagOverrides.setState({ overrides: { studentMarketplace: false } });
    await signInAs(DAYO);
    await openApp('/profile');
    await screen.findByTestId('profile-name', {}, T);
    expect(screen.queryByTestId('profile-campus')).toBeNull();
    expect(screen.queryByTestId('profile-student-verification')).toBeNull();
    await act(async () => appRouter.push('/seller/bank-account'));
    expect(await screen.findByTestId('bank-start', {}, T)).toBeTruthy();
  });

  it('an adult student adds a bank account as usual', async () => {
    await signInAs(TEMI);
    await openApp('/seller/bank-account');
    expect(await screen.findByTestId('bank-start', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('bank-payout-guard')).toBeNull();
  });
});
