import { config } from '@/lib/config';

/**
 * App analytics, the same shape as the web's (apps/web/src/lib/analytics.ts). Mock mode logs to
 * the console; PostHog can replace `send` later (ask first) without touching call sites.
 * Never send tokens, links or personal data.
 */
export type AnalyticsEvent =
  | { event: 'buy_tapped'; props: { productId: string } }
  | { event: 'checkout_opened'; props: { orderId: string; method: string } }
  | { event: 'payment_succeeded'; props: { orderId: string; method: string | null } }
  | { event: 'payment_failed'; props: { orderId: string; reason: string } }
  | { event: 'payment_pending'; props: { orderId: string; method: string | null } }
  | { event: 'pay_again_tapped'; props: { orderId: string; method: string } }
  | { event: 'push_soft_ask_shown'; props: { moment: string } }
  | { event: 'push_soft_ask_answered'; props: { moment: string; yes: boolean } }
  | { event: 'notification_opened'; props: { event: string; appState: string } }
  // F10 search and discovery. Queries are what buyers typed (no personal data is asked for).
  | {
      event: 'search_performed';
      props: { query: string; kind: string; resultCount: number; filters: SearchFilterProps };
    }
  | {
      event: 'search_no_results';
      props: { query: string; kind: string; filters: SearchFilterProps };
    }
  | { event: 'filter_applied'; props: { filter: string; value: string | null; source: string } }
  | { event: 'result_tapped'; props: { kind: string; position: number; id: string; query: string } }
  | { event: 'home_section_tapped'; props: { sectionType: string; position: number; id: string } }
  | { event: 'category_opened'; props: { category: string; source: string } };

/** Filters as sent to the server (kobo for prices). */
export type SearchFilterProps = {
  type: string | null;
  category: string | null;
  minPriceKobo: number | null;
  maxPriceKobo: number | null;
  sort: string;
};

type Sender = (event: string, props: Record<string, unknown>) => void;

let send: Sender = (event, props) => {
  if (config.useMocks && process.env.NODE_ENV !== 'test') console.info('[analytics]', event, props);
};

export function track<K extends AnalyticsEvent['event']>(
  event: K,
  props: Extract<AnalyticsEvent, { event: K }>['props'],
) {
  try {
    send(event, props);
  } catch {
    // Analytics must never break the app.
  }
}

/** Tests and a future PostHog adapter replace the sender. */
export function setAnalyticsSender(sender: Sender) {
  send = sender;
}
