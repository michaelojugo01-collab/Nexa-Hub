import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { api, mockEvents } from '@/lib/api/client';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const see = (id: string) => screen.findByTestId(id, {}, T);
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id, {}, T), text);

describe('running an event (R15 Part B)', () => {
  beforeEach(async () => {
    await resetEarnerTest();
    useFlagOverrides.getState().setOverride('events', true);
    useFlagOverrides.getState().setOverride('eventEarlyPayouts', true);
    await signInAs('+2348031234567');
  });
  afterEach(async () => {
    await act(async () => useHideAmounts.setState({ hidden: false }));
    resetEarnerTest.flags();
  });

  it('money: the server’s figures, and an early payout for exactly the amount shown', async () => {
    await openApp('/seller/events/evt_fx_design_night');
    await press('my-event-money');
    await elapse(600);
    const shown = (await api.getEventMoney('evt_fx_design_night')).early!;
    expect(shown.canRequest).toBe(true);
    const send = jest.spyOn(api, 'requestEarlyPayout');
    await press('event-early-request');
    await elapse(700);
    await press('event-early-confirm');
    await waitFor(
      () =>
        expect(send).toHaveBeenCalledWith('evt_fx_design_night', {
          expectedAmount: shown.available,
        }),
      T,
    );
    await elapse(900);
    const after = (await api.getEventMoney('evt_fx_design_night')).early!;
    expect(after.canRequest).toBe(false);
  });

  it('"Hide amounts" covers every amount here too', async () => {
    await act(async () => useHideAmounts.setState({ hidden: true }));
    await openApp('/seller/events/evt_fx_settled/money');
    expect(await see('event-statement')).toBeOnTheScreen();
    expect(screen.queryAllByText(/₦\s*\d/)).toHaveLength(0);
  });

  it('guests: searched by the server; a phone number only from who agreed', async () => {
    await openApp('/seller/events/evt_fx_live/guests');
    await see('event-guests-count');
    const all = (await api.listEventAttendees('evt_fx_live', { limit: 50 })).data;
    const quiet = all.filter((g) => !g.phone && !g.email);
    expect(quiet.length).toBeGreaterThan(0);
    await type('event-guests-search', all[0]!.code);
    await elapse(900);
    await waitFor(() => expect(screen.queryByTestId(`guest-${all[1]!.ticketId}`)).toBeNull(), T);
    expect(await see(`guest-${all[0]!.ticketId}`)).toBeOnTheScreen();
  });

  it('messages: one way, to everyone with a ticket', async () => {
    await openApp('/seller/events/evt_fx_design_night/messages');
    await type('event-message-text', 'Doors open an hour earlier.');
    await press('event-message-send');
    expect(await screen.findByText('Doors open an hour earlier.', {}, T)).toBeOnTheScreen();
  });

  it('helpers: added by username, removed after a clear question', async () => {
    await openApp('/seller/events/evt_fx_live/helpers');
    const before = (await api.listEventStaff('evt_fx_live')).data;
    await see(`helper-${before[0]!.id}`);
    await press('helper-add');
    await elapse(700);
    await type('helper-username', '@nobody_here_1');
    await press('helper-save');
    expect(await see('helper-error')).toBeOnTheScreen();
    await type('helper-username', 'chidi');
    await press('helper-save');
    await waitFor(
      async () =>
        expect((await api.listEventStaff('evt_fx_live')).data).toHaveLength(before.length + 1),
      T,
    );
    await elapse(900);
    await press(`helper-${before[0]!.id}-remove`);
    await elapse(700);
    await press('helper-remove-confirm');
    await elapse(900);
    expect((await api.listEventStaff('evt_fx_live')).data).toHaveLength(before.length);
  });

  it('details: only what changed is sent, and a new title waits for Nexa', async () => {
    const change = jest.spyOn(api, 'changeEventDetails');
    await openApp('/seller/events/evt_fx_design_night');
    await press('my-event-details');
    await elapse(600);
    expect(await see('event-details-save')).toBeDisabled();
    await type('event-details-title', 'Design night, second edition');
    await press('event-details-save');
    await waitFor(() => expect(change).toHaveBeenCalled(), T);
    expect(change.mock.calls[0]![1]).toEqual({
      title: 'Design night, second edition',
      expectedVersion: expect.any(Number),
    });
    await elapse(900);
    expect(await see('my-event-change')).toHaveTextContent(/second edition/);
  });

  it('moving: without a date yet, with the rule from the server', async () => {
    await openApp('/seller/events/evt_fx_design_night/date');
    await press('event-date-unknown');
    expect(await see('event-date-rule')).toHaveTextContent(/cancelled and everyone is refunded/);
    await press('event-date-save');
    await elapse(900);
    expect((await api.getMyEvent('evt_fx_design_night')).state).toBe('postponed');
    expect(await see('my-event-new-date')).toBeOnTheScreen();
  });

  it('cancelling: says everyone is refunded in full, asks once more, then it is done', async () => {
    await openApp('/seller/events/evt_fx_design_night');
    await press('my-event-cancel');
    await elapse(600);
    expect(await see('event-cancel-effects')).toHaveTextContent(/all their money back/);
    await type('event-cancel-message', 'The venue flooded, sorry everyone.');
    await press('event-cancel-next');
    await elapse(700);
    await press('event-cancel-confirm');
    await elapse(900);
    expect((await api.getMyEvent('evt_fx_design_night')).state).toBe('cancelled');
    expect(mockEvents!.db.events.evt_fx_design_night!.state).toBe('cancelled');
  });

  it('early payouts switched off: no trace of them', async () => {
    useFlagOverrides.getState().setOverride('eventEarlyPayouts', false);
    await openApp('/seller/events/evt_fx_design_night/money');
    await see('event-statement');
    expect(screen.queryByTestId('event-early')).toBeNull();
  });
});
