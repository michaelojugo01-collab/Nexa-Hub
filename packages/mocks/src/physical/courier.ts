/**
 * The courier adapter (R5 Part B, proposed; docs/decisions.md 2026-12-21 R5 Part B).
 *
 * The orders mock talks to couriers only through `CourierProvider`, so a real provider (GIG,
 * Kwik, Sendbox…) can replace the mock one without touching the order rules. Nothing about the
 * provider reaches the app except its name and service on a quote, and the tracking events.
 */

const HOUR = 3_600_000;

export type CourierService = {
  /** Stable key, e.g. `standard`. */
  service: string;
  /** Shown to the buyer: "Mock Express · Standard". */
  label: string;
  feeKobo: number;
  etaLabel: string;
  /** R6: the last day of the quoted ETA (days after payment; 0 = the same day). */
  etaDaysMax: number;
};

export type CourierTrackingStep = {
  type: 'picked_up' | 'in_transit' | 'out_for_delivery' | 'delivered';
  label: string;
  /** Hours after booking (the mock's pretend schedule). */
  afterHours: number;
};

export type CourierError = {
  at: string;
  operation: 'quote' | 'book' | 'track' | 'cancel';
  message: string;
};

export interface CourierProvider {
  readonly key: string;
  readonly name: string;
  /** Services for a delivery from the store's state to the buyer's. Throws when the provider is down. */
  quote(input: { fromState: string; toState: string }): CourierService[];
  /** Books a pickup. Throws when it fails (the seller can try again or deliver it themselves). */
  book(input: { orderId: string; service: string; toState: string }): { trackingNumber: string };
  /** The tracking steps for a booking, in order. Throws when the provider is down. */
  tracking(trackingNumber: string): CourierTrackingStep[];
}

export class CourierUnavailable extends Error {}

/** "Mock Express": Standard everywhere, Express inside the same state. Prices in kobo. */
export class MockExpressCourier implements CourierProvider {
  readonly key = 'mock';
  readonly name = 'Mock Express';
  /** Dev settings: the provider's API is down (quotes, booking and tracking all fail). */
  down = false;
  /** Dev settings and tests: the next booking fails once. */
  failNextBooking = false;
  private seq = 7000;

  private check(operation: CourierError['operation']) {
    if (this.down) {
      throw new CourierUnavailable(`${this.name} didn’t answer (${operation}).`);
    }
  }

  quote({ fromState, toState }: { fromState: string; toState: string }): CourierService[] {
    this.check('quote');
    const same = fromState === toState;
    const services: CourierService[] = [
      {
        service: 'standard',
        label: `${this.name} · Standard`,
        feeKobo: same ? 300_000 : 650_000,
        etaLabel: same ? '1–2 days' : '3–5 days',
        etaDaysMax: same ? 2 : 5,
      },
    ];
    if (same) {
      services.push({
        service: 'express',
        label: `${this.name} · Express`,
        feeKobo: 450_000,
        etaLabel: 'Same day',
        etaDaysMax: 0,
      });
    }
    return services;
  }

  book({ service }: { orderId: string; service: string; toState: string }) {
    this.check('book');
    if (this.failNextBooking) {
      this.failNextBooking = false;
      throw new CourierUnavailable(`${this.name} couldn’t find a rider for this pickup.`);
    }
    if (service !== 'standard' && service !== 'express') {
      throw new CourierUnavailable(`${this.name} doesn’t offer that service.`);
    }
    return { trackingNumber: `MX${++this.seq}NG` };
  }

  tracking(): CourierTrackingStep[] {
    this.check('track');
    return [
      { type: 'picked_up', label: 'Picked up by Mock Express', afterHours: 2 },
      { type: 'in_transit', label: 'On the way', afterHours: 6 },
      { type: 'out_for_delivery', label: 'Out for delivery', afterHours: 20 },
      { type: 'delivered', label: 'Delivered by Mock Express', afterHours: 26 },
    ];
  }
}

/** Keeps each provider's recent errors for the admin status page (newest first, 10 at most). */
export class CourierAdapter {
  private errors: Record<string, CourierError[]> = {};

  constructor(readonly providers: CourierProvider[]) {}

  get active(): CourierProvider {
    return this.providers[0]!;
  }

  record(provider: CourierProvider, operation: CourierError['operation'], e: unknown, at: number) {
    const list = (this.errors[provider.key] ??= []);
    list.unshift({
      at: new Date(at).toISOString(),
      operation,
      message: e instanceof Error ? e.message : String(e),
    });
    list.splice(10);
  }

  status() {
    return {
      providers: this.providers.map((p, i) => ({
        key: p.key,
        name: p.name,
        active: i === 0,
        up: !(p instanceof MockExpressCourier && p.down),
        lastErrors: (this.errors[p.key] ?? []).map((e) => ({ ...e })),
      })),
    };
  }

  reset() {
    this.errors = {};
    for (const p of this.providers) {
      if (p instanceof MockExpressCourier) {
        p.down = false;
        p.failNextBooking = false;
      }
    }
  }
}

export const hours = (n: number) => n * HOUR;
