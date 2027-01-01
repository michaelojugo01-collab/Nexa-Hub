import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { api, mockEvents } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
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

describe('getting tickets (R15)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('paid: the server’s prices and promo code, a held place, then tickets once it is paid', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/events/evt_fx_design_night');
    await press('event-get-tickets');
    expect(await see('choose-next')).toBeDisabled();
    await press('choose-tt_design_regular-more');
    await elapse(600);
    expect(await see('choose-quote-total')).toHaveTextContent(/₦5,000/);
    await press('choose-promo-open');
    await type('choose-promo', 'NOPE');
    await press('choose-promo-apply');
    await elapse(600);
    expect(await screen.findByText(/doesn’t work for this event/, {}, T)).toBeOnTheScreen();
    await type('choose-promo', 'kaya10');
    await press('choose-promo-apply');
    await elapse(600);
    expect(await see('choose-quote-discount')).toHaveTextContent(/₦500/);
    expect(screen.getByTestId('choose-quote-total')).toHaveTextContent(/₦4,500/);
    await press('choose-next');
    expect(await see('checkout-held')).toHaveTextContent(/1[45]:\d\d/);
    expect(screen.getByTestId('checkout-pay')).toBeDisabled();
    await press('checkout-use-my-name');
    const work = await api.getEvent('evt_fx_design_night');
    const ask = work.questions.find((q) => q.required)!;
    await press(`checkout-question-${ask.id}-0`);
    await press('ticket-terms-tick');
    const before = (await api.listMyTickets({ group: 'upcoming' })).data.length;
    await press('checkout-pay');
    await see('mock-checkout-card_success');
    expect((await api.listMyTickets({ group: 'upcoming' })).data).toHaveLength(before);
    await elapse(600);
    await press('mock-checkout-card_success');
    await elapse(8_000);
    expect(await see('tickets-ready')).toBeOnTheScreen();
    expect((await api.listMyTickets({ group: 'upcoming' })).data).toHaveLength(before + 1);
    await press('tickets-ready-open');
    expect(await see('ticket-code')).toHaveTextContent(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
  });

  it('free: no payment, and nothing in Orders', async () => {
    on();
    await signInAs(NGOZI);
    const orders = (await api.listOrders()).data.length;
    const event = await api.getEvent('evt_fx_meetup');
    await openApp('/events/evt_fx_meetup/tickets');
    await press(`choose-${event.ticketTypes[0]!.id}-more`);
    await elapse(600);
    await press('choose-next');
    await see('checkout-held');
    expect(screen.queryByTestId('ticket-method-card')).toBeNull();
    await press('ticket-terms-tick');
    await press('checkout-pay');
    expect(await see('tickets-ready')).toBeOnTheScreen();
    expect((await api.listOrders()).data).toHaveLength(orders);
  });

  it('the hold runs out: the places go back, and paying is no longer offered', async () => {
    on();
    await signInAs(NGOZI);
    await openApp('/events/evt_fx_afterdark/tickets');
    const event = await api.getEvent('evt_fx_afterdark');
    await press(`choose-${event.ticketTypes[0]!.id}-more`);
    await elapse(600);
    await press('choose-next');
    await see('checkout-held');
    await elapse(15 * 60_000 + 5_000);
    expect(await see('checkout-expired')).toBeOnTheScreen();
    expect(screen.queryByTestId('checkout-pay')).toBeNull();
  });

  it('sold out while choosing: says so, and holds nothing', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/events/evt_fx_design_night/tickets');
    await press('choose-tt_design_vip-more');
    await elapse(600);
    await act(async () => void (await mockEvents!.devSellOut('evt_fx_design_night', true)));
    await press('choose-next');
    await elapse(800);
    expect(screen.queryByTestId('checkout-held')).toBeNull();
    expect(await see('choose-block')).toBeOnTheScreen();
  });

  it('18+ needs the tick; an online event never shows its link', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/events/evt_fx_workshop');
    await see('event-where');
    expect(JSON.stringify(await api.getEvent('evt_fx_workshop'))).not.toMatch(/joinUrl|zoom\.us/i);
    await openApp.go('/events/evt_fx_afterdark/tickets');
    const event = await api.getEvent('evt_fx_afterdark');
    await press(`choose-${event.ticketTypes[0]!.id}-more`);
    await elapse(600);
    await press('choose-next');
    await press('ticket-terms-tick');
    expect(screen.getByTestId('checkout-pay')).toBeDisabled();
    await press('checkout-age');
    await waitFor(() => expect(screen.getByTestId('checkout-pay')).toBeEnabled(), T);
  });
});
