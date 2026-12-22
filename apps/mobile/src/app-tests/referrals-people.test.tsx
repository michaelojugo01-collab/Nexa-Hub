import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { mockReferrals, mockServer } from '@/lib/api/client';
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

  it('lists referred people with the server’s status and opens the timeline', async () => {
    useFlagOverrides.setState({ overrides: { referrals: true } });
    await signInAs(ADAEZE);
    await mockReferrals!.getProgramme(undefined); // load before seeding
    const joinedAt = Date.now() - 2 * 86_400_000;
    mockReferrals!.seedPerson({
      id: 'usr_test_funmi',
      displayName: 'Funmi A.',
      username: 'funmi',
      storeName: 'Funmi Prints',
      storeSlug: null,
      isSeller: true,
      phoneMasked: '+234 809 *** 1111',
      joinedAt,
    });
    mockReferrals!.seedReferral({
      referrerId: 'usr_adaeze',
      referredId: 'usr_test_funmi',
      code: 'ADAEZE',
      source: 'link',
      createdAt: joinedAt,
      deviceId: null,
      signals: ['first_hundred'],
      review: 'pending',
      blocked: false,
      verifiedAt: null,
    });
    await renderRouter('./src/app', { initialUrl: '/account/refer' });
    expect(await screen.findByTestId('refer-review-note')).toBeOnTheScreen();
    const row = (await screen.findAllByTestId(/^referred-ref_[^-]+$/))[0]!;
    expect(row).toHaveTextContent(/Funmi Prints/);
    expect(row).toHaveTextContent(/review/i);
    await fireEvent.press(row);
    expect(await screen.findByTestId('referred-person-steps')).toBeOnTheScreen();
    expect(screen.getByTestId('referred-person-name')).toHaveTextContent('Funmi Prints');
    expect(await screen.findByTestId('referred-person-no-earnings')).toBeOnTheScreen();
  });
});
