import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { mockEarnings, mockReferrals, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

/** A buyer with referral pay reaches Earnings and identity checks without becoming a seller. */
describe('Getting paid as a buyer (R8)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: { referrals: true } });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('Profile → Earnings shows the referral entry and what it waits for, then verification', async () => {
    await signInAs('+2348055550000'); // Chidi, a buyer
    await mockReferrals!.getProgramme(undefined);
    await mockEarnings!.addR8Entry({
      userId: 'usr_chidi',
      type: 'referral',
      amountKobo: 250_000,
      availableAt: Date.now() - 1000,
      onHold: false,
      note: 'Referral: a sale by Tolu’s store',
      r8: { kind: 'commission', referralId: 'ref_test', commissionId: 'cms_test' },
    });
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByTestId('profile-earnings', {}, { timeout: 10_000 }));
    expect(
      await screen.findByTestId('earnings-no-payout-identity_required', {}, { timeout: 10_000 }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('seller-only')).toBeNull();
    // The entry shows although there was never a sale; seller-only parts don't.
    expect(await screen.findByText('Referral earning')).toBeOnTheScreen();
    expect(screen.queryByTestId('earnings-link-analytics')).toBeNull();
    expect(screen.queryByTestId('earnings-fee-note')).toBeNull();
    await fireEvent.press(screen.getByTestId('earnings-no-payout-action'));
    expect(
      await screen.findByTestId('verification-allows', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/referral and ambassador pay/);
  });
});
