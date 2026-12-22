import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///insights.png', mimeType: 'image/png', fileSize: 200_000 }],
  })),
}));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const on = (...flags: FlagKey[]) =>
  flags.forEach((f) => useFlagOverrides.getState().setOverride(f, true));
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));

describe('clippers after the views lock (R14 Part B)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('adds the insights screenshot once', async () => {
    on('campaigns');
    await signInAs(CHIDI);
    await openApp('/campaigns/posts/sub_fx_chidi_locked');
    await press('post-insights-add');
    expect(await screen.findByTestId('post-insights-added', {}, T)).toBeOnTheScreen();
    expect(screen.queryByTestId('post-insights-add')).toBeNull();
    expect(screen.queryByTestId('post-earned')).toBeNull();
  });

  it('asks Nexa about a rejection', async () => {
    on('campaigns');
    await signInAs(CHIDI);
    await openApp('/campaigns/posts/sub_fx_chidi_dispute');
    await press('post-dispute');
    await elapse(700);
    fireEvent.changeText(await screen.findByTestId('dispute-message', {}, T), 'short');
    await press('dispute-send');
    expect(await screen.findByText(/10 characters or more/, {}, T)).toBeOnTheScreen();
    fireEvent.changeText(screen.getByTestId('dispute-message'), 'The sound is clear on my phone.');
    await press('dispute-send');
    await waitFor(() => expect(screen.queryByTestId('post-dispute')).toBeNull(), T);
    expect(screen.getByTestId('post-state')).toHaveTextContent(/Nexa/);
  });

  it('shows what a checked post earned, in Earnings too', async () => {
    on('campaigns');
    await signInAs(CHIDI);
    await openApp('/campaigns/posts/sub_fx_chidi_done');
    expect(await screen.findByTestId('post-earned', {}, T)).toHaveTextContent(/₦/);
    expect(screen.queryByTestId('post-views-estimated')).toBeNull();
    await press('post-see-earnings');
    expect(await screen.findByTestId('sale-detail-net', {}, T)).toHaveTextContent(/₦/);
    expect(screen.queryByTestId('sale-detail-gross')).toBeNull();
    await openApp.go('/seller/earnings');
    expect(await screen.findByText('Campaigns', {}, T)).toBeOnTheScreen();
  });

  it('Top clippers: ranks and views, never money, and hiding yourself', async () => {
    on('campaigns', 'earnerLeaderboards');
    await signInAs(CHIDI);
    await openApp('/leaderboards?tab=clippers');
    expect(await screen.findByTestId('clippers-note', {}, T)).toBeOnTheScreen();
    expect(screen.queryByText(/₦/)).toBeNull();
    fireEvent(await screen.findByTestId('clippers-hide', {}, T), 'valueChange', true);
    await waitFor(
      () => expect(screen.getByTestId('clippers-me-label')).toHaveTextContent(/hidden/i),
      T,
    );
    expect(screen.queryByTestId('clipper-row-chidi')).toBeNull();
  });
});
