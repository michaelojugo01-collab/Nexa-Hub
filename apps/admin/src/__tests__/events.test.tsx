import type { AdminEventCreate } from '@nexa/api-contract';
import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel, signInAs } from '@/test/render';

const REASON = 'Checked the place, the organiser and the tickets.';
const NOTE = 'The hall told us it isn’t booked that day.';
const JOIN = 'https://meet.example.com/very-secret-room';

/** R15 on, as the owner would switch it on. */
function eventsOn() {
  const backend = createMockBackend({
    flagOn: (f) => ['events', 'eventTransfers', 'eventEarlyPayouts'].includes(f),
  });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}
type User = Awaited<ReturnType<typeof renderPanel>>['user'];
async function confirm(user: User, dialog: string) {
  await user.type(await screen.findByTestId(`${dialog}-reason`), REASON);
  await user.click(screen.getByTestId(`${dialog}-confirm`));
}
async function audited(action: string) {
  await signInAs('super_admin');
  expect((await adminApi.listAuditLog({ limit: 20 })).data).toContainEqual(
    expect.objectContaining({ action, reason: REASON }),
  );
}
const soon = (days: number, hours = 0) =>
  new Date(Date.now() + days * 86_400_000 + hours * 3_600_000).toISOString();
const nexaEvent = (): AdminEventCreate => ({
  title: 'Nexa sellers online',
  categorySlug: 'business',
  description: 'An evening of questions and answers for sellers.',
  kind: 'online',
  startsAt: soon(20),
  endsAt: soon(20, 2),
  doorsAt: null,
  venue: null,
  onlinePlatform: 'Zoom',
  joinUrl: JOIN,
  capacity: 200,
  coverUrl: 'https://cdn.nexahub.ng/events/sellers.jpg',
  refundPolicy: 'until_24_hours',
  minimumAge: null,
  ticketTypes: [{ name: 'Free place', price: null, quantity: 200 }],
  reason: REASON,
});

describe('events (R15)', () => {
  it('shows the reserve and what waits; support only looks', async () => {
    const { user } = await renderPanel('/events', { as: 'support', backend: eventsOn() });
    expect(await screen.findByTestId('reserve-limit')).toHaveTextContent('₦2,000,000');
    expect(screen.queryByTestId('events-create')).toBeNull();
    expect(screen.queryByTestId('event-reserve-open')).toBeNull();
    expect(await screen.findByTestId('events-tab-early')).toHaveTextContent('(1)');
    await user.click(screen.getByTestId('events-tab-early'));
    const table = await screen.findByTestId('early-payouts-table');
    await user.click(await within(table).findByText('Needs two approvals'));
    expect(await screen.findByTestId('early-dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('early-approve')).toBeNull();
    expect(screen.queryByTestId('early-refuse')).toBeNull();
  });

  it('only a super-admin changes the reserve, and it must cover what is out', async () => {
    const backend = eventsOn();
    const first = await renderPanel('/events', { as: 'finance', backend });
    await screen.findByTestId('reserve-limit');
    expect(screen.queryByTestId('event-reserve-open')).toBeNull();
    first.unmount();
    const { user } = await renderPanel('/events', { as: 'super_admin', backend });
    await user.click(await screen.findByTestId('event-reserve-open'));
    await confirm(user, 'event-reserve');
    expect(await screen.findByTestId('event-reserve-error')).toHaveTextContent(/whole naira/);
    await user.type(screen.getByTestId('event-reserve-amount'), '3,000,000');
    await user.click(screen.getByTestId('event-reserve-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('reserve-limit')).toHaveTextContent('₦3,000,000'),
    );
  });

  it('a bigger early payout needs two different people', async () => {
    const backend = eventsOn();
    const first = await renderPanel('/events?view=early', { as: 'finance', backend });
    await first.user.click(await screen.findByText('Needs two approvals'));
    await first.user.click(await screen.findByTestId('early-approve'));
    await confirm(first.user, 'early-decision');
    await first.user.click(await screen.findByText('Needs one more approval'));
    expect(await screen.findByTestId('early-second-person')).toBeInTheDocument();
    expect(screen.queryByTestId('early-approve')).toBeNull();
    first.unmount();
    const { user } = await renderPanel('/events?view=early', { as: 'finance2', backend });
    await user.click(await screen.findByText('Needs one more approval'));
    await user.click(await screen.findByTestId('early-approve'));
    await confirm(user, 'early-decision');
    expect(await screen.findByText('Paid to their balance')).toBeInTheDocument();
    await audited('events.early_payout_approve');
  });

  it('trust: shows the checks, and finance can remove it', async () => {
    const backend = eventsOn();
    const { user } = await renderPanel('/events?view=organisers&trusted=true', {
      as: 'finance',
      backend,
    });
    const table = await screen.findByTestId('event-organisers-table');
    await user.click((await within(table).findAllByText('Trusted', { ignore: 'option' }))[0]!);
    expect(await screen.findByTestId('organiser-checks')).toHaveTextContent(/Yes/);
    await user.click(screen.getByTestId('organiser-remove'));
    await confirm(user, 'organiser-trust');
    await waitFor(() => expect(screen.queryByTestId('organiser-trust')).toBeNull());
    await audited('events.trust_remove');
  });

  it('cancelling needs the title typed and words for guests, and refunds everyone', async () => {
    const { user } = await renderPanel('/events/evt_fx_design_night', {
      as: 'finance',
      backend: eventsOn(),
    });
    await user.click(await screen.findByTestId('event-cancel'));
    const title = screen.getByRole('heading', { level: 1, hidden: true }).textContent!;
    expect(await screen.findByTestId('event-action-confirm')).toBeDisabled();
    await user.type(screen.getByTestId('event-action-typed'), title);
    await confirm(user, 'event-action');
    expect(await screen.findByTestId('event-action-note-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('event-action-note'), NOTE);
    await user.click(screen.getByTestId('event-action-confirm'));
    await waitFor(() => expect(screen.getByTestId('event-state')).toHaveTextContent('Cancelled'));
    expect(screen.getByTestId('event-net')).toHaveTextContent('₦0');
    expect(screen.getByTestId('event-held')).toHaveTextContent('₦0');
    await audited('events.cancel');
  });

  it('pays out an event with no check-ins only when Nexa says so', async () => {
    const backend = eventsOn();
    const first = await renderPanel('/events?view=waiting', { as: 'moderator', backend });
    expect(await screen.findByText('No check-ins: pay out?')).toBeInTheDocument();
    first.unmount();
    const { user } = await renderPanel('/events/evt_fx_no_show', { as: 'finance', backend });
    await user.click(await screen.findByTestId('event-settle'));
    await confirm(user, 'event-action');
    await waitFor(() => expect(screen.getByTestId('event-state')).toHaveTextContent('Settled'));
  });

  it('Nexa’s own event: someone else approves it, and the join link is never shown', async () => {
    const backend = eventsOn();
    await signInAs('moderator');
    const { id } = await adminApi.createEvent(nexaEvent());
    const first = await renderPanel(`/events/${id}`, { backend });
    expect(await screen.findByTestId('event-own-proposal')).toBeInTheDocument();
    expect(screen.queryByTestId('event-approve')).toBeNull();
    expect(screen.getByTestId('event-online-host')).toHaveTextContent('meet.example.com');
    expect(document.body.innerHTML).not.toContain('very-secret-room');
    first.unmount();
    const { user } = await renderPanel(`/events/${id}`, { as: 'super_admin', backend });
    await user.click(await screen.findByTestId('event-approve'));
    await confirm(user, 'event-action');
    await waitFor(() => expect(screen.getByTestId('event-state')).toHaveTextContent('On sale'));
  });

  it('the form checks what is missing and shows what the server refuses', async () => {
    const { user } = await renderPanel('/events', { as: 'moderator', backend: eventsOn() });
    await user.click(await screen.findByTestId('events-create'));
    await user.click(await screen.findByTestId('nexa-event-submit'));
    expect(await screen.findByTestId('nexa-event-title-error')).toBeInTheDocument();
    expect(screen.getByTestId('nexa-event-venueName-error')).toBeInTheDocument();
    expect(screen.getByTestId('nexa-event-ticket-0-name-error')).toBeInTheDocument();
    await user.selectOptions(screen.getByTestId('nexa-event-kind'), 'online');
    expect(screen.queryByTestId('nexa-event-venueName')).toBeNull();
    expect(screen.getByTestId('nexa-event-joinUrl')).toBeInTheDocument();
  });

  it('a ticket let in on two phones: both scans, side by side', async () => {
    const { user } = await renderPanel('/events?view=conflicts', {
      as: 'support',
      backend: eventsOn(),
    });
    await user.click((await screen.findAllByText('Happening now', { ignore: 'option' }))[0]!);
    expect(await screen.findByText(/guests were let in/)).toBeInTheDocument();
    expect(screen.getByTestId('event-check-ins-conflicts')).toBeChecked();
    const few = (await screen.findAllByTestId('event-scan')).length;
    expect(few).toBeGreaterThan(1);
    await user.click(screen.getByTestId('event-check-ins-conflicts'));
    await waitFor(() => expect(screen.getAllByTestId('event-scan').length).toBeGreaterThan(few));
  });

  it('a case about tickets shows what the phones at the door recorded', async () => {
    const backend = eventsOn();
    await signInAs('moderator');
    const [one] = (await adminApi.listDisputes({})).data;
    const dispute = await adminApi.getDispute(one!.id);
    const spy = vi.spyOn(adminApi, 'getDispute').mockResolvedValue({
      ...dispute,
      event: {
        eventId: 'evt_1',
        title: 'Open Studio Evening',
        whenLabel: 'Sat 5 Dec',
        stateLabel: 'Ended',
        checkInLabel: '1 of 2 guests were let in',
        tickets: [
          { code: 'AB12', name: 'Chidi O', stateLabel: 'Checked in', scans: ['6:02 pm on Door'] },
          { code: 'CD34', name: 'Ada N', stateLabel: 'Ready', scans: [] },
        ],
      },
    });
    await renderPanel(`/disputes/${one!.id}`, { backend });
    const door = await screen.findByTestId('dispute-event');
    expect(door).toHaveTextContent('6:02 pm on Door');
    expect(door).toHaveTextContent('Never scanned');
    spy.mockRestore();
  });
});
