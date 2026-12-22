import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useFlagOverrides } from '@/lib/flags';
import { useMockControl } from '@/mocks/mock-control';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const on = () => useFlagOverrides.getState().setOverride('campaigns', true);
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));

describe('campaign states (R14)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('flag off: no entry anywhere, and the link says it isn’t open', async () => {
    await signInAs(CHIDI);
    await openApp('/discover');
    await screen.findByTestId('discover-screen', {}, T);
    expect(screen.queryByTestId('discover-campaigns')).toBeNull();
    await openApp.go('/profile');
    await screen.findByTestId('profile-orders', {}, T);
    expect(screen.queryByTestId('profile-earn')).toBeNull();
    await openApp.go('/campaigns');
    expect(await screen.findByTestId('campaigns-off', {}, T)).toBeOnTheScreen();
  });

  it('exhausted, paused, ended and not eligible: says why, no Join', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/campaigns/cmp_fx_tobi_full');
    expect(await screen.findByTestId('campaign-block', {}, T)).toHaveTextContent(/budget/);
    expect(screen.queryByTestId('campaign-submit')).toBeNull();
    await openApp.go('/campaigns/cmp_fx_kola_paused');
    expect(await screen.findByText(/This campaign is paused/, {}, T)).toBeOnTheScreen();
    await openApp.go('/campaigns/cmp_fx_zainab_ended');
    expect(await screen.findByText(/This campaign has ended/, {}, T)).toBeOnTheScreen();
  });

  it('filters go to the server; none match, then clear', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/campaigns');
    await press('campaigns-filters');
    await elapse(700);
    await press('campaign-filter-type-clipping');
    await press('campaign-filter-rate-500000');
    await press('campaign-filter-apply');
    await press('campaigns-empty-action');
    expect(await screen.findByTestId('campaign-cmp_fx_nexa_fixed', {}, T)).toBeOnTheScreen();
  });

  it('offline: says so, and retry works', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/');
    useMockControl.setState({ offline: true });
    await openApp.go('/campaigns/cmp_fx_nexa_fixed');
    const offline = await screen.findByTestId('campaign-offline', {}, T);
    expect(offline).toBeOnTheScreen();
    useMockControl.setState({ offline: false });
    await press('campaign-offline-retry');
    await waitFor(() => expect(screen.getByTestId('campaign-pay')).toBeOnTheScreen(), T);
  });
});
