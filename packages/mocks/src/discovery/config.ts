/**
 * R10 feed settings (proposed defaults, not final; docs/decisions.md 2026-12-21 "R10").
 * The ONE place the scoring reads its weights from. Admins can change the weights (super-admin,
 * with a reason, audited); everything else here is a fixed rule of the mock server.
 */

export type FeedWeightValues = {
  recency: number;
  velocity: number;
  rating: number;
  trust: number;
  match: number;
};

/** score = Σ weight × part (each part 0–1), times the feedback multiplier. */
export const DEFAULT_FEED_WEIGHTS: FeedWeightValues = {
  recency: 0.25,
  velocity: 0.3,
  rating: 0.1,
  trust: 0.15,
  match: 0.2,
};

/** Recency halves every this many days. */
export const RECENCY_HALF_LIFE_DAYS = 14;
/** Fixed page size, so "at most 2 per seller per page" means the same everywhere. */
export const FEED_PAGE_SIZE = 20;
export const FEED_MAX_PER_SELLER = 2;
/** Featured items go to these 1-based positions across the whole feed. */
export const FEED_FEATURED_POSITIONS = [3, 12, 24] as const;
/** How many pages the feed has before "You're all caught up". */
export const FEED_MAX_ITEMS = 200;

/** Placeholder until R11 (reviews): every item gets the same neutral rating. */
export const NEUTRAL_RATING = 0.5;

/** Trust parts (sum 1). */
export const TRUST = { verified: 0.5, lowRefunds: 0.3, noWarnings: 0.2 } as const;
/** A refund rate under this counts as low. */
export const LOW_REFUND_RATE = 0.05;

/** Category match: an interest or a followed store, or a category seen in the last 30 days. */
export const MATCH = { interestOrFollowed: 1, viewedCategory: 0.6 } as const;
export const MATCH_LOOKBACK_DAYS = 30;

/** Feedback multipliers, for 30 days. "Not interested" removes the item for good. */
export const FEWER_FROM_SELLER = 0.5;
export const FEWER_LIKE_THIS = 0.6;
export const FEEDBACK_DAYS = 30;

/** Cold start (signed in, interests but no history): a third each. */
export const COLD_START_MIX = ['trending', 'new', 'interest'] as const;

/** Leaderboards: at least this many sales in the period to be ranked. */
export const LEADERBOARD_MIN_SALES = 3;
