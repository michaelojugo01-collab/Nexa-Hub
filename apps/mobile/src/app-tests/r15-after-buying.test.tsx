import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import { api, mockEvents } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const see = (id: string) => screen.findByTestId(id, {}, T);

describe('after buying a ticket (R15 Part B)', () => {
  beforeEach(async () => {
    await resetEarnerTest();
    useFlagOverrides.getState().setOverride('events', true);
    await signInAs(CHIDI);
  });
  afterEach(async () => {
    await act(async () => {});
    jest.restoreAllMocks();
    resetEarnerTest.flags();
  });

  it('a refund: what comes back and where to, then the code is gone', async () => {
    await openApp('/tickets/tkt_fx_chidi_1');
    await press('ticket-refund');
    await elapse(700);
    expect(await see('ticket-refund-amount')).toHaveTextContent(/₦/);
    await press('ticket-refund-confirm');
    await elapse(900);
    expect(await see('ticket-state')).toHaveTextContent(/refunded/i);
    expect(screen.queryByTestId('ticket-qr')).toBeNull();
    expect((await api.getMyTicket('tkt_fx_chidi_1')).state).toBe('refunded');
  });

  it('joining opens the link at once, and no screen or cache ever holds it', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await openApp('/tickets/tkt_fx_chidi_now');
    await press('ticket-join-now');
    await waitFor(() => expect(open).toHaveBeenCalled(), T);
    const url = open.mock.calls[0]![0];
    expect(url).toMatch(/^https:\/\//);
    await elapse(600);
    expect(screen.queryByText(new RegExp(new URL(url).host))).toBeNull();
    const kept = [
      ...queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
      ...queryClient
        .getMutationCache()
        .getAll()
        .map((m) => m.state.data),
    ];
    expect(JSON.stringify(kept)).not.toContain(url);
  });

  it('too early: the time it opens, and no button', async () => {
    await openApp('/tickets/tkt_fx_chidi_online');
    expect(await see('ticket-join')).toBeOnTheScreen();
    expect(screen.queryByTestId('ticket-join-now')).toBeNull();
  });

  it('cancelled: the notice says where the money is; postponed: keep it or get it back', async () => {
    await mockEvents!.dev.cancel('evt_fx_design_night');
    await openApp('/tickets/tkt_fx_chidi_1');
    expect(await see('ticket-notice')).toHaveTextContent(/cancelled.*on its way back/i);
    expect(screen.queryByTestId('ticket-refund')).toBeNull();
    await openApp.go('/tickets/tkt_fx_chidi_film');
    await waitFor(() => expect(screen.getByTestId('ticket-notice')).toHaveTextContent(/moved/i), T);
    expect(await see('ticket-refund')).toBeOnTheScreen();
  });

  it('messages from the organiser are read only', async () => {
    await openApp('/tickets/tkt_fx_chidi_1');
    await press('ticket-updates');
    await elapse(700);
    expect(await see('event-updates-list')).toBeOnTheScreen();
    expect(await screen.findByText(/can’t reply/i, {}, T)).toBeOnTheScreen();
  });

  it('a guest who was there reviews it; the rating shows on the organiser’s events', async () => {
    await openApp('/tickets/tkt_fx_chidi_yesterday');
    await press('ticket-review-open');
    await elapse(700);
    expect(await see('event-review-send')).toBeDisabled();
    await press('event-stars-4');
    await press('event-review-send');
    await elapse(900);
    expect(await see('ticket-review-stars')).toBeOnTheScreen();
    await openApp.go('/events/evt_fx_postponed');
    await press('event-rating');
    expect(await see('event-reviews-rating')).toHaveTextContent(/4.0/);
  });
});
