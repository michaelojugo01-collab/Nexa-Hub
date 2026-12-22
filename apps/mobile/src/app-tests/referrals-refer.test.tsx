import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

const ADAEZE = '+2348031234567';

/** R8 Refer and earn: behind `referrals`, terms before the first share, the server's statuses. */
describe('Refer and earn', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('asks for the programme terms before the first share, then opens the share kit', async () => {
    useFlagOverrides.setState({ overrides: { referrals: true } });
    await signInAs(ADAEZE);
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await screen.findByTestId('profile-seller-row');
    await fireEvent.press(await screen.findByTestId('profile-refer'));
    expect(await screen.findByTestId('refer-code')).toHaveTextContent('ADAEZE');
    expect(screen.getByTestId('refer-people-empty')).toBeOnTheScreen();
    expect(screen.getByTestId('refer-terms-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('refer-copy-link')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('refer-share'));
    expect(await screen.findByTestId('referral-terms-doc-draft')).toBeOnTheScreen();
    expect(screen.getByTestId('referral-terms-accept')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('referral-terms-tick'));
    await fireEvent.press(screen.getByTestId('referral-terms-accept'));

    expect(await screen.findByTestId('refer-copy-link')).toBeOnTheScreen();
    expect(screen.queryByTestId('refer-terms-card')).not.toBeOnTheScreen();
    expect((await api.getMyReferrals()).terms.accepted).toBe(true);
    await fireEvent.press(screen.getByTestId('refer-share'));
    expect(await screen.findByTestId('share-kit-whatsapp')).toBeOnTheScreen();
    expect(screen.getByTestId('share-kit-qr')).toBeOnTheScreen();
    expect(screen.getByTestId('share-kit-card')).toBeOnTheScreen();
  });
});
