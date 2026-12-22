import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { mockReferrals, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

/** R8 ambassadors: only the `ambassadors` flag is on; the numbers are the server's. */
describe('Ambassador dashboard', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: { ambassadors: true } });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('opens from Profile for an ambassador, says what a sign-up is missing, terms first', async () => {
    await signInAs('+2348031234567');
    await mockReferrals!.getProgramme(undefined); // load before seeding
    const now = Date.now();
    mockReferrals!.seedAmbassador({
      userId: 'usr_adaeze',
      campusId: 'cmp_unilag',
      since: now - 40 * 86_400_000,
      active: true,
      version: 1,
    });
    mockReferrals!.seedPerson({
      id: 'usr_test_funmi',
      displayName: 'Funmi A.',
      username: 'funmi',
      storeName: null,
      storeSlug: null,
      isSeller: false,
      phoneMasked: '+234 809 *** 1111',
      joinedAt: now,
    });
    mockReferrals!.seedReferral({
      referrerId: 'usr_adaeze',
      referredId: 'usr_test_funmi',
      code: 'ADAEZE',
      source: 'link',
      createdAt: now,
      deviceId: null,
      signals: [],
      review: 'approved',
      blocked: false,
      verifiedAt: null,
    });
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByTestId('profile-ambassador'));
    expect(screen.queryByTestId('profile-refer')).not.toBeOnTheScreen();
    expect(await screen.findByTestId('ambassador-progress-label')).toHaveTextContent(/0 of 10/);
    const row = await screen.findByTestId(/^ambassador-signup-ref_[^-]+$/);
    expect(row).toHaveTextContent(/Needs to list a product or make a purchase/);
    await fireEvent.press(screen.getByTestId('ambassador-share'));
    expect(await screen.findByTestId('referral-terms-tick')).toBeOnTheScreen();
  });
});
