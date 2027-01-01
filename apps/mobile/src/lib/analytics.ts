import type { EventSource } from '@nexa/api-contract';

import { config } from '@/lib/config';
import { noteFunnelEvent } from '@/lib/events/funnel-log';
import { enqueueEvent, type QueuedEvent } from '@/lib/events/queue';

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
  | { event: 'category_opened'; props: { category: string; source: string } }
  // F11 behaviour (also queued for POST /v1/events; never personal data)
  | {
      event: 'product_view';
      props: { productId: string; storeId: string | null; source: EventSource };
    }
  | { event: 'store_view'; props: { storeId: string; source: EventSource } }
  | { event: 'checkout_started'; props: { productId: string; method: string } }
  | { event: 'content_opened'; props: { productId: string } }
  | { event: 'share_tapped'; props: { productId: string | null; storeId: string | null } }
  | { event: 'follow'; props: { storeId: string } }
  // R8: which share channel was used (no code, link or personal data).
  | { event: 'referral_share'; props: { channel: string; source: 'referral' | 'ambassador' } }
  | { event: 'unfollow'; props: { storeId: string } }
  // Onboarding Phase 5: the funnel, to time the targets (sign-up to a verified account under
  // 90 s, seller sign-up to a first product under 5 min, a problem reported in 3 taps). Only
  // step ids and times: the server works out durations; the app never judges a target.
  | { event: 'onboarding_step_viewed'; props: { step: FunnelStep } }
  | { event: 'account_verified'; props: { newAccount: boolean } }
  | { event: 'onboarding_finished'; props: { next: 'launch' | 'home' } }
  | { event: 'product_published'; props: { productId: string; inLaunch: boolean } }
  | { event: 'explainer_opened'; props: { explainerId: string; screen: string } }
  // R12: which figures were on, by key; never an amount.
  | { event: 'level_up_shown'; props: { level: string } }
  | {
      event: 'earner_card_shared';
      props: { shape: string; how: 'share' | 'save'; figures: string[] };
    }
  | { event: 'leaderboard_viewed'; props: { month: string; category: string | null } }
  | { event: 'challenge_joined'; props: { challengeId: string } }
  | { event: 'reward_claimed'; props: { rewardId: string } }
  | { event: 'airdrop_shown'; props: { airdropId: string } }
  // R14: ids only, never a link, a handle or an amount.
  | { event: 'campaign_joined'; props: { campaignId: string } }
  | { event: 'campaign_post_submitted'; props: { campaignId: string } }
  | { event: 'campaign_sent_for_review'; props: { campaignId: string } }
  // R15: ids only, never a code, a name or an amount.
  | { event: 'ticket_checkout_started'; props: { eventId: string } }
  | { event: 'ticket_sent'; props: { eventId: string } }
  | { event: 'event_sent'; props: { eventId: string } }
  | { event: 'tip_shown'; props: { tipId: string; kind: string } }
  | { event: 'tip_dismissed'; props: { tipId: string } }
  | { event: 'report_problem_started'; props: { orderId: string; entry: ReportEntry } }
  | { event: 'report_problem_sent'; props: { orderId: string; entry: ReportEntry } }
  // R10 For You: ids, kinds, positions and the server's reason code only (never text typed).
  | { event: 'feed_impression'; props: FeedEventProps }
  | { event: 'feed_click'; props: FeedEventProps };

export type FeedEventProps = {
  itemId: string;
  kind: string;
  position: number;
  reason: string;
  productId: string | null;
  storeId: string | null;
  featured: boolean;
};

/** The onboarding screens, in order (launch_* is the seller fast path, Steps 1–3). */
export const FUNNEL_STEPS = [
  'welcome',
  'phone',
  'code',
  'terms',
  'intent',
  'name',
  'interests',
  'launch_pick',
  'launch_1',
  'launch_2',
  'launch_3',
] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

/** Where "Report a problem" was opened from (to count taps per entry). */
export type ReportEntry = 'order' | 'library_menu' | 'other';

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

/** The analytics events that are also behaviour for seller analytics (POST /v1/events). */
function toBehaviour(event: string, p: Record<string, unknown>): QueuedEvent | null {
  const id = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : null);
  switch (event) {
    case 'product_view':
      return {
        type: 'product_view',
        productId: id('productId'),
        storeId: id('storeId'),
        source: p.source as EventSource,
      };
    case 'store_view':
      return { type: 'store_view', storeId: id('storeId'), source: p.source as EventSource };
    case 'buy_tapped':
      return { type: 'buy_tapped', productId: id('productId') };
    case 'checkout_started':
      return {
        type: 'checkout_started',
        productId: id('productId'),
        props: { method: id('method') },
      };
    case 'payment_succeeded':
      return { type: 'payment_succeeded', props: { orderId: id('orderId') } };
    case 'content_opened':
      return { type: 'content_opened', productId: id('productId') };
    case 'share_tapped':
      return { type: 'share_tapped', productId: id('productId'), storeId: id('storeId') };
    case 'follow':
    case 'unfollow':
      return { type: event, storeId: id('storeId') };
    case 'feed_impression':
    case 'feed_click':
      return {
        type: event,
        productId: id('productId'),
        storeId: id('storeId'),
        source: 'feed',
        props: {
          itemId: id('itemId'),
          kind: id('kind'),
          reason: id('reason'),
          position: typeof p.position === 'number' ? p.position : null,
          featured: p.featured === true,
        },
      };
    case 'search_performed':
      return {
        type: 'search',
        source: 'search',
        props: {
          query: id('query'),
          results: typeof p.resultCount === 'number' ? p.resultCount : null,
        },
      };
    default:
      return null;
  }
}

export function track<K extends AnalyticsEvent['event']>(
  event: K,
  props: Extract<AnalyticsEvent, { event: K }>['props'],
) {
  try {
    const behaviour = toBehaviour(event, props as Record<string, unknown>);
    if (behaviour) enqueueEvent(behaviour);
  } catch {
    // Analytics must never break the app.
  }
  try {
    noteFunnelEvent(event, props as Record<string, unknown>);
  } catch {
    // The dev log is best effort.
  }
  try {
    send(event, props);
  } catch {
    // A failing logger must not lose the event either.
  }
}

/** Tests and a future PostHog adapter replace the sender. */
export function setAnalyticsSender(sender: Sender) {
  send = sender;
}
