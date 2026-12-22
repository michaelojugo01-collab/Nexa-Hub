import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { rememberReferral, usePendingReferral } from '@/features/onboarding/referral-store';
import { api, mockReferrals, mockServer } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

/** R8 sign-up code: "Referred by", and a refused code never blocks joining. */
describe('referral code at sign-up', () => {
  beforeEach(async () => {
    await resetAppState();
    useAuthStore.setState({ status: 'restoring' });
    await mockServer!.reset();
    usePendingReferral.setState({ code: null });
    useFlagOverrides.setState({ overrides: { referrals: true } });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('prefills a link’s code, names the referrer, and lets a blocked code be skipped', async () => {
    // Adaeze used this same phone: the server refuses without saying why.
    await mockReferrals!.getProgramme(undefined);
    mockReferrals!.seedDevice('usr_adaeze', await secureStorage.getDeviceId());
    rememberReferral('/?ref=adaeze&utm_source=referral');

    await renderRouter('./src/app', { initialUrl: '/' });
    await fireEvent.press(await screen.findByTestId('welcome-get-started'));
    await fireEvent.changeText(await screen.findByTestId('phone-input-field'), '0809 222 7777');
    await fireEvent.press(screen.getByTestId('phone-submit'));
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
    await fireEvent.press(await screen.findByTestId('accept-terms-tick'));
    await fireEvent.press(screen.getByTestId('accept-terms-continue'));

    expect(await screen.findByTestId('intent-referral-referrer')).toHaveTextContent(
      /referred by Adaeze Okafor/i,
    );
    await fireEvent.press(screen.getByTestId('intent-option-buy'));
    const refusal = await screen.findByTestId('intent-referral-error');
    expect(refusal).not.toHaveTextContent(/device|phone|bank/i);
    await fireEvent.press(screen.getByTestId('intent-referral-skip'));
    expect(await screen.findByTestId('username-screen')).toBeOnTheScreen();
    expect((await api.getOnboarding()).intent).toBe('buy');
  });
});
