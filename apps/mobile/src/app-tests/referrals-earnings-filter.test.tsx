import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

/** R8 in Earnings (F7): the Referrals filter comes and goes with the flags. */
describe('Referrals in Earnings', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('shows the filter only while a referral module is on', async () => {
    await signInAs('+2348031234567');
    await renderRouter('./src/app', { initialUrl: '/seller/earnings' });
    expect(await screen.findByTestId('earnings-filter-sale')).toBeOnTheScreen();
    expect(screen.queryByTestId('earnings-filter-referral')).not.toBeOnTheScreen();
    await act(async () => useFlagOverrides.getState().setOverride('ambassadors', true));
    await fireEvent.press(await screen.findByTestId('earnings-filter-referral'));
    await waitFor(() => expect(screen.queryAllByTestId(/^tx-row-[^-]+$/)).toHaveLength(0));
  });
});
