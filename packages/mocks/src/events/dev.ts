import { DAY, EVENT_RULES as RULES, HOUR, MINUTE, momentLabel, SELLING_STATES } from './rules';
import type { EventRecord, MockEventServer } from './server';
import { signTicket } from './tokens';

/**
 * R15 tools for Dev settings and the demo scanner (mock only, never in a release build): the
 * moments an event goes through, both sides of the door, and codes that should be refused.
 */
export type DevMoment = { key: string; label: string; at: number; when: string };
export type DevCode = { key: string; label: string; token: string };

export class EventDev {
  constructor(private readonly core: MockEventServer) {}

  private async event(id: string): Promise<EventRecord | undefined> {
    await this.core.tick();
    return this.core.db.events[id];
  }

  /** What is still to come for this event, soonest first. */
  async moments(id: string): Promise<DevMoment[]> {
    const e = await this.event(id);
    if (!e?.input.startsAt || !e.input.endsAt) return [];
    const at = (s: string | null | undefined) => (s ? Date.parse(s) : null);
    const [start, end] = [Date.parse(e.input.startsAt), Date.parse(e.input.endsAt)];
    const until = this.core.partB.refundUntil(e);
    const all: [string, string, number | null][] = [
      ...e.input.ticketTypes.flatMap((t): [string, string, number | null][] => [
        [`sales-${t.id}`, `${t.name}: sales start`, at(t.salesStartAt)],
        [`early-${t.id}`, `${t.name}: early price ends`, at(t.earlyBird?.until)],
      ]),
      ['refunds', 'Refunds close', typeof until === 'number' ? until : null],
      ['early-closes', 'Early payouts close', start - RULES.earlyUntilHours * HOUR],
      ['transfers', 'Transfers close', e.input.transfersAllowed ? this.core.cutoffOf(e) : null],
      e.kind === 'in_person'
        ? ['door', 'Check-in opens', this.core.partB.opensAt(e)]
        : ['join', 'The online room opens', start - RULES.joinMinutes * MINUTE],
      ['start', 'It starts', start],
      ['end', 'It ends', end],
      ['hold', 'The hold ends', end + RULES.holdHours * HOUR],
      [
        'no-date',
        'No new date: cancelled',
        e.state === 'postponed' && e.postponedAt ? e.postponedAt + RULES.postponeDays * DAY : null,
      ],
    ];
    return all
      .filter((m): m is [string, string, number] => m[2] !== null && m[2] > this.core.now())
      .sort((a, b) => a[2] - b[2])
      .map(([key, label, when]) => ({ key, label, at: when, when: momentLabel(when) }));
  }
  /** Moves the whole pretend server's clock to just after a moment. */
  async goTo(at: number) {
    const wait = at + MINUTE - this.core.now();
    if (wait > 0) await this.core.options.earnings.advanceTime(wait);
    await this.core.tick();
    return wait > 0;
  }
  async cancel(id: string) {
    const e = await this.event(id);
    if (!e || ![...SELLING_STATES, 'postponed', 'live'].includes(e.state)) return false;
    await this.core.partB.cancelEvent(e, 'The organiser had to cancel. We’re sorry.', 'nexa');
    return true;
  }
  async postpone(id: string) {
    const e = await this.event(id);
    if (!e || !SELLING_STATES.includes(e.state)) return false;
    Object.assign(e, { state: 'postponed', postponedAt: this.core.now() });
    await this.core.partB.moved(e, null, 'The venue has a problem. We’re finding a new date.');
    return true;
  }
  private usable(id: string) {
    return this.core.partB.ticketsOf(id).filter((t) => t.state === 'active');
  }
  /** Somebody's ticket goes to Ngozi at once: the old code is now a screenshot of nothing. */
  async transfer(id: string) {
    await this.event(id);
    const to = await this.core.options.auth.findUserById('usr_ngozi');
    const t = this.usable(id).find((x) => x.holderId !== to?.id);
    if (!t || !to) return false;
    this.core.moveTicket(t, to);
    await this.core.persist();
    return true;
  }
  /** Two doors without network scan the same ticket; the later scan reaches us first. */
  async twoPhones(id: string) {
    const e = await this.event(id);
    const t = this.usable(id)[0];
    if (!e || !t || this.core.now() < this.core.partB.opensAt(e)) return false;
    const now = this.core.now();
    let flagged = 0;
    for (const [minutesAgo, name] of [
      [3, 'Side gate'],
      [9, 'Main gate'],
    ] as const) {
      const scan = {
        id: this.core.id('scn'),
        ticketId: t.id,
        version: t.version,
        token: null,
        method: 'manual' as const,
        letIn: true,
        at: now - minutesAgo * MINUTE,
      };
      const by = { deviceId: `dev-${name}`, deviceName: name, staffId: e.organiserId };
      if (this.core.partB.judge(e, scan, null, by)) flagged += 1;
    }
    await this.core.persist();
    await this.core.partB.tellConflicts(e, flagged);
    return true;
  }
  /** What a demo scanner can "see" without a camera: good codes, and every kind of bad one. */
  async codes(id: string): Promise<DevCode[]> {
    const e = await this.event(id);
    if (!e) return [];
    const all = this.core.partB.ticketsOf(id);
    const sign = (t: { id: string; eventId: string; version: number }) => signTicket(t);
    const out: DevCode[] = [];
    for (const t of all.filter((x) => x.state === 'active').slice(0, 3))
      out.push({ key: `good-${t.id}`, label: `${t.holderName}’s ticket`, token: await sign(t) });
    const used = all.find((t) => t.state === 'checked_in');
    if (used) out.push({ key: 'used', label: 'A used ticket', token: await sign(used) });
    const sent = all.find((t) => t.state === 'transferred_out');
    if (sent)
      out.push({
        key: 'sent',
        label: 'Screenshot of a ticket that was sent on',
        token: await sign({ ...sent, version: 1 }),
      });
    const back = all.find((t) => ['refunded', 'revoked'].includes(t.state));
    if (back)
      out.push({
        key: 'refunded',
        label: 'A refunded ticket',
        token: await sign({ ...back, version: back.version - 1 }),
      });
    const other = Object.values(this.core.db.tickets).find(
      (t) => t.eventId !== id && t.state === 'active',
    );
    if (other)
      out.push({ key: 'other', label: 'Another event’s ticket', token: await sign(other) });
    const real = await sign({ id: all[0]?.id ?? 'tkt_none', eventId: id, version: 1 });
    out.push({
      key: 'fake',
      label: 'A fake code',
      token: `${real.slice(0, -10)}FAKEFAKEAA`,
    });
    return out;
  }
}
