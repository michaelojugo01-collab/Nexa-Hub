import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { api, mockChallenges } from '@/lib/api/client';
import { useCheckoutDraft } from '@/features/physical-checkout/draft-store';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
const REWARD = '/seller/rewards/rwd_chl_fx_closers_usr_adaeze';

describe('reward claims (R12 Part B)', () => {
  beforeEach(async () => {
    await resetEarnerTest();
    useCheckoutDraft.getState().reset();
  });
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('needs a size and an address, claims once, then follows Nexa’s steps', async () => {
    // Only rewards on: the address book works without physical orders.
    useFlagOverrides.getState().setOverride('rewards', true);
    await signInAs(ADAEZE);
    const claim = jest.spyOn(api, 'claimReward');
    await openApp(REWARD);
    expect(await screen.findByTestId('reward-size-XXL', {}, T)).toBeDisabled();
    await fireEvent.press(screen.getByTestId('reward-claim'));
    expect(claim).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('reward-size-L'));
    const saved = (await api.listAddresses()).data;
    if (!saved.length) {
      await screen.findByTestId('reward-no-address', {}, T);
      await fireEvent.press(screen.getByTestId('reward-claim'));
      expect(claim).not.toHaveBeenCalled();
    }
    const address = await api.createAddress({
      name: 'Adaeze',
      phone: ADAEZE,
      street: '12 Allen Avenue',
      state: 'lagos',
      lga: 'Ikeja',
      landmark: null,
      notes: null,
      isDefault: false,
    });
    await act(async () => useCheckoutDraft.getState().setAddress(address.id));
    const { queryClient } = require('@/lib/api/query-client');
    await act(async () => queryClient.invalidateQueries());
    await fireEvent.press(await screen.findByTestId(`reward-address-${address.id}`, {}, T));
    await fireEvent.press(screen.getByTestId('reward-claim'));
    expect(await screen.findByTestId('reward-tracker', {}, T)).toBeOnTheScreen();
    expect(claim).toHaveBeenCalledWith(expect.any(String), { size: 'L', addressId: address.id });
    expect(screen.getByTestId('reward-your-size')).toHaveTextContent('L');
    expect(screen.queryByTestId('reward-claim')).toBeNull();

    await mockChallenges!.devMoveReward('usr_adaeze');
    await mockChallenges!.devMoveReward('usr_adaeze');
    await act(async () => queryClient.invalidateQueries());
    await waitFor(() => expect(screen.getByTestId('reward-tracking')).toHaveTextContent(/GIG/), T);
    claim.mockRestore();
  });

  it('flag off: says so', async () => {
    await signInAs(ADAEZE);
    await openApp(REWARD);
    expect(await screen.findByTestId('reward-off', {}, T)).toBeOnTheScreen();
    await elapse(100);
  });
});
