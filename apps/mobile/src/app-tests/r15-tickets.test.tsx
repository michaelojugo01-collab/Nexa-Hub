import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useFlagOverrides } from '@/lib/flags';
import { useMockControl } from '@/mocks/mock-control';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const NGOZI = '+2348044440000';
const on = (...keys: ('events' | 'eventTransfers' | 'studentMarketplace')[]) =>
  (['events', ...keys] as const).forEach((k) => useFlagOverrides.getState().setOverride(k, true));
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id, {}, T), text);
const see = (id: string) => screen.findByTestId(id, {}, T);

describe('my tickets (R15)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('opens without network, from the phone’s secure storage, and goes on sign-out', async () => {
    on('eventTransfers');
    await signInAs(CHIDI);
    await openApp('/tickets');
    await press('ticket-tkt_fx_chidi_1');
    await see('ticket-code');
    await elapse(800);
    expect(await secureStorage.getSavedTicketIds()).toContain('tkt_fx_chidi_1');
    useMockControl.setState({ offline: true });
    await act(async () => queryClient.clear());
    await openApp.go('/tickets');
    await see('tickets-saved');
    await openApp.go('/tickets/tkt_fx_chidi_1');
    expect(await see('ticket-code')).toHaveTextContent(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
    useMockControl.setState({ offline: false });
    await act(async () => void (await secureStorage.clearSession()));
    expect(await secureStorage.getSavedTicketIds()).toEqual([]);
    expect(await secureStorage.getSavedTicket('tkt_fx_chidi_1')).toBeNull();
  });

  it('send: the old code stops at once, and taking it back gives a new one', async () => {
    on('eventTransfers');
    await signInAs(CHIDI);
    const first = await api.getMyTicket('tkt_fx_chidi_1');
    await openApp('/tickets/tkt_fx_chidi_1/send');
    await type('send-username', 'ngozi');
    await press('send-next');
    expect(await see('send-check-to')).toHaveTextContent(/ngozi/i);
    await press('send-confirm');
    await see('transfer-state');
    expect((await api.getMyTicket('tkt_fx_chidi_1')).token).toBeNull();
    await press('transfer-cancel');
    await elapse(900);
    const back = await api.getMyTicket('tkt_fx_chidi_1');
    expect(back.version).toBeGreaterThan(first.version);
    expect(back.token).not.toBe(first.token);
  });

  it('accept: terms first, then a ticket of my own; nobody else can open the offer', async () => {
    on('eventTransfers');
    await signInAs(CHIDI);
    await openApp('/ticket-transfers/tto_fx_to_chidi');
    expect(await see('transfer-accept')).toBeDisabled();
    await press('ticket-terms-tick');
    await press('transfer-accept');
    await elapse(900);
    expect(await see('ticket-code')).toBeOnTheScreen();
    await resetEarnerTest();
    on('eventTransfers');
    await signInAs(NGOZI);
    await openApp('/ticket-transfers/tto_fx_to_chidi');
    await waitFor(() => expect(screen.queryByTestId('transfer-accept')).toBeNull(), T);
    expect(await see('transfer-not-found')).toBeOnTheScreen();
  });

  it('with transfers off there is no way to send', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/tickets/tkt_fx_chidi_1');
    await see('ticket-code');
    expect(screen.queryByTestId('ticket-send')).toBeNull();
  });
});
