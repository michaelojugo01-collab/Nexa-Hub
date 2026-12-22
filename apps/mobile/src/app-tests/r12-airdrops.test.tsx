import { act, fireEvent, screen } from 'expo-router/testing-library';

import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockAirdrops, mockEarner } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { AMAKA, amaka, elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

describe('airdrops in Earnings (R12 Part B)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
    useHideAmounts.setState({ hidden: false });
  });

  it('one small moment, its own entry, and never sales volume', async () => {
    useFlagOverrides.getState().setOverride('airdrops', true);
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 1_000_000);
    const before = mockEarner!.volumeOf(amaka);
    await mockAirdrops!.devSend(amaka, 1_500_000, 'winning a challenge');
    expect(mockEarner!.volumeOf(amaka)).toBe(before);
    await openApp('/seller/earnings');
    expect(await screen.findByTestId('airdrop-moment-message', {}, T)).toHaveTextContent(
      'Nexa sent you ₦15,000 for winning a challenge',
      { exact: false },
    );
    await act(async () => useHideAmounts.setState({ hidden: true }));
    expect(screen.getByTestId('airdrop-moment-message')).not.toHaveTextContent(/15,000/);
    await elapse(500);
    expect((await api.listMyAirdrops()).data[0]!.seen).toBe(true);
    await fireEvent.press(screen.getByTestId('airdrop-moment-close'));
    expect(screen.queryByTestId('airdrop-moment')).toBeNull();
    const tx = (await api.listEarningsTransactions({})).data.find((t) => t.type === 'airdrop')!;
    expect(await screen.findByTestId(`tx-row-${tx.id}-airdrop`, {}, T)).toBeTruthy();
    expect(screen.queryByTestId(`tx-row-${tx.id}-breakdown`)).toBeNull();
  });

  it('flag off: no moment', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/earnings');
    await screen.findByTestId('earnings-list', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('airdrop-moment')).toBeNull();
  });
});
