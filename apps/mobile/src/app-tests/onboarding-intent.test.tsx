import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { usePendingReferral, rememberReferral } from '@/features/onboarding/referral-store';
import { useReturnTo } from '@/features/stores/return-to';
import { api, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

/** New account up to the intent question (phone → code → terms). */
async function toIntent(phone: string) {
  const router = await renderRouter('./src/app', { initialUrl: '/' });
  await fireEvent.press(await screen.findByTestId('welcome-get-started'));
  await fireEvent.changeText(await screen.findByTestId('phone-input-field'), phone);
  await fireEvent.press(screen.getByTestId('phone-submit'));
  await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
  await fireEvent.press(await screen.findByTestId('accept-terms-tick'));
  await fireEvent.press(screen.getByTestId('accept-terms-continue'));
  expect(await screen.findByTestId('intent-screen')).toBeOnTheScreen();
  return router;
}

async function fillProfile(username: string) {
  await fireEvent.changeText(await screen.findByTestId('display-name-input-field'), 'Bola Ade');
  await fireEvent.changeText(screen.getByTestId('username-input-field'), username);
  expect(await screen.findByText('✓ Available', {}, { timeout: 3000 })).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('username-submit'));
}

describe('onboarding: what brings you to Nexa', () => {
  beforeEach(async () => {
    await resetAppState();
    useAuthStore.setState({ status: 'restoring' });
    await mockServer!.reset();
    useReturnTo.setState({ path: null });
    usePendingReferral.setState({ code: null });
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('sends sellers from name and username straight into the fast path (two steps)', async () => {
    const router = await toIntent('0809 222 3333');
    await fireEvent.press(screen.getByTestId('intent-option-sell'));
    expect(await screen.findByTestId('onboarding-step')).toHaveTextContent(/2 of 2/i);
    await fillProfile('bola_sells');

    await waitFor(() => expect(router.getPathname()).toBe('/seller/launch'));
    expect(await screen.findByTestId('launch-start')).toBeOnTheScreen();
    expect(useAuthStore.getState().onboarding).toBe(false);
    expect((await api.getOnboarding()).intent).toBe('sell');
  });

  it('keeps a ?ref= code from a link even while referrals are off (D3)', async () => {
    rememberReferral('/store/jollofacademy?ref=adaeze&src=ref_code');
    await toIntent('0809 222 4444');
    expect(screen.queryByTestId('intent-referral')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('intent-option-buy'));
    expect(await screen.findByTestId('username-screen')).toBeOnTheScreen();
    expect(await api.getOnboarding()).toMatchObject({ intent: 'buy', referralCode: 'ADAEZE' });
    expect(usePendingReferral.getState().code).toBeNull();
  });

  it('shows the student chip and the referral field behind their flags, and the server’s error for a bad code', async () => {
    useFlagOverrides.setState({ overrides: { studentMarketplace: true, referrals: true } });
    await toIntent('0809 222 5555');
    await fireEvent.press(screen.getByTestId('intent-student'));
    await fireEvent.press(screen.getByTestId('intent-referral-link'));
    await fireEvent.changeText(await screen.findByTestId('intent-referral-field'), 'nobody1');
    await fireEvent.press(screen.getByTestId('intent-option-both'));
    expect(await screen.findByTestId('intent-referral-error')).toBeOnTheScreen();
    expect(screen.getByTestId('intent-screen')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('intent-referral-field'), 'jollofacademy');
    await fireEvent.press(screen.getByTestId('intent-option-both'));
    // R7: a student picks a campus next (or skips), then carries on.
    expect(await screen.findByTestId('student-campus-skip')).toBeOnTheScreen();
    await fireEvent.press((await screen.findAllByText('UNILAG'))[0]!);
    expect(await screen.findByTestId('username-screen')).toBeOnTheScreen();
    expect((await api.getMyCampus()).campus?.id).toBe('cmp_unilag');
    expect(await api.getOnboarding()).toMatchObject({
      intent: 'both',
      student: true,
      referralCode: 'JOLLOFACADEMY',
    });
  });

  it('lets people change the answer later from Profile', async () => {
    await signInAs('+2348055550000'); // Chidi, a buyer
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    await act(async () => appRouter.push('/profile'));
    const row = await screen.findByTestId('profile-intent');
    await waitFor(() => expect(row).toHaveTextContent(/Buying/));
    await fireEvent.press(row);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(600); // the sheet opens
    });
    await fireEvent.press(await screen.findByTestId('intent-sheet-option-both'));
    await waitFor(() =>
      expect(screen.getByTestId('profile-intent')).toHaveTextContent(/Buying and selling/),
    );
    expect((await api.getOnboarding()).intent).toBe('both');
  });
});
