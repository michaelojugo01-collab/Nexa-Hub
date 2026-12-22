/**
 * R11 review fixtures (relative dates, rebuilt on every reset). Every seeded review comes from
 * a verified purchase on the server side; the synthetic buyers below stand for past customers
 * whose orders the mock doesn't model (the generated catalogue has no orders either).
 *
 * Volumes (the brief's 0 / 2 / 15 / 500):
 * - prd_040 Adire Colouring Pages: 0 reviews.
 * - prd_025 Kente-Inspired Wallpaper Set: 1 (Chidi's, with Adaeze's reply).
 * - prd_013 Aso-Ebi Colour Palette Guide: 2 (below the minimum of 3).
 * - prd_007 Adire Textile Mockups: 15, every star, replies, one reported, one held by a
 *   screening word, one hidden after a refund.
 * - prd_001 Ankara Print Pattern Pack: 500 (generated, mostly 4–5 stars).
 * - Other stores' products get a handful each so search sort and "4★ & up" have something to do.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type SeedReview = {
  id: string;
  orderId: string;
  userId: string;
  reviewerName: string;
  /** How old the reviewer's account was when they reviewed (bombing rules), in days. */
  accountAgeDays: number;
  productId: string;
  rating: number;
  text: string | null;
  agoMs: number;
  state?: 'published' | 'held' | 'hidden_refunded';
  heldBy?: string;
  reply?: { text: string; agoMs: number };
  reports?: {
    userId: string;
    reason: 'fake' | 'offensive' | 'off_topic' | 'personal_information' | 'conflict_of_interest';
    detail: string | null;
    agoMs: number;
  }[];
};

const FIRST = [
  'Tolu',
  'Ifeoma',
  'Bola',
  'Kunle',
  'Zainab',
  'Emeka',
  'Funmi',
  'Yemi',
  'Ngozi',
  'Sade',
  'Musa',
  'Ada',
  'Segun',
  'Halima',
  'Obinna',
  'Kemi',
  'Uche',
  'Bisi',
  'Femi',
  'Amina',
];
const INITIAL = 'ABDEFGIKLMNOSTUY';

/** Deterministic pseudo-random numbers (same fixtures every reset). */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10_000) / 10_000;
  };
}

const name = (i: number) => `${FIRST[i % FIRST.length]} ${INITIAL[(i * 7) % INITIAL.length]}.`;

const ADIRE: Omit<
  SeedReview,
  'id' | 'orderId' | 'userId' | 'reviewerName' | 'accountAgeDays' | 'productId'
>[] = [
  {
    rating: 5,
    text: 'Exactly what I needed for my fabric shop’s Instagram. The mockups look real.',
    agoMs: 2 * DAY,
    reply: { text: 'Thank you! Tag us when you post, we’d love to see it.', agoMs: 1 * DAY },
  },
  { rating: 5, text: 'Clean files, easy to edit in Photoshop. Worth every naira.', agoMs: 4 * DAY },
  {
    rating: 4,
    text: 'Good set. I wish there were more folded-fabric angles.',
    agoMs: 6 * DAY,
    reply: {
      text: 'Thanks for the idea. More angles are coming in the next update.',
      agoMs: 5 * DAY,
    },
  },
  { rating: 4, text: null, agoMs: 8 * DAY },
  { rating: 5, text: 'My customers thought I hired a photographer.', agoMs: 10 * DAY },
  { rating: 3, text: 'Nice, but the PSD is big and slow on my laptop.', agoMs: 12 * DAY },
  { rating: 5, text: 'Second purchase from this store. Always quality.', agoMs: 15 * DAY },
  {
    rating: 2,
    text: 'Only some mockups work with smart objects. Took me a while to figure out.',
    agoMs: 18 * DAY,
    reply: {
      text: 'Sorry about that. All files have smart objects now; please download again.',
      agoMs: 17 * DAY,
    },
  },
  { rating: 4, text: 'Very good value for the price.', agoMs: 21 * DAY },
  {
    rating: 1,
    text: 'This is a copy of another seller’s work, do not buy.',
    agoMs: 23 * DAY,
    reports: [
      {
        userId: 'usr_adaeze',
        reason: 'fake',
        detail: 'This buyer never complained to us and the claim isn’t true.',
        agoMs: 22 * DAY,
      },
    ],
  },
  { rating: 5, text: 'Love the adire patterns, very authentic.', agoMs: 26 * DAY },
  { rating: 4, text: 'Helpful guide included. Thanks!', agoMs: 30 * DAY },
  { rating: 5, text: 'Beautiful. Will buy the next pack.', agoMs: 34 * DAY },
  {
    rating: 3,
    text: 'Okay overall. Call me on 0803 000 0000 for my own designs.',
    agoMs: 3 * DAY,
    state: 'held',
    heldBy: 'call me',
  },
  { rating: 1, text: 'Didn’t work for me at all.', agoMs: 9 * DAY, state: 'hidden_refunded' },
];

const ASO_EBI: Omit<
  SeedReview,
  'id' | 'orderId' | 'userId' | 'reviewerName' | 'accountAgeDays' | 'productId'
>[] = [
  { rating: 5, text: 'The colour combinations saved my wedding planning.', agoMs: 5 * DAY },
  { rating: 4, text: 'Simple and useful.', agoMs: 11 * DAY },
];

const POSITIVE = [
  'Great quality, easy to follow.',
  'Worth it. I learnt a lot.',
  'Clear and practical.',
  'Very good for the price.',
  'Exactly as described.',
  'Helpful, recommended to my friends.',
  null,
];
const MIXED = [
  'Good, but could be more detailed.',
  'Okay. Some parts were too basic for me.',
  null,
];
const NEGATIVE = ['Not what I expected.', 'Too short for the price.', null];

/** A generated block of reviews for one product: `count`, with a star bias (0 = harsh, 1 = kind). */
function generated(
  productId: string,
  count: number,
  kindness: number,
  seed: number,
  maxAgeDays = 120,
): SeedReview[] {
  const r = rng(seed);
  const out: SeedReview[] = [];
  for (let i = 0; i < count; i += 1) {
    const roll = r();
    const rating =
      roll < kindness * 0.62
        ? 5
        : roll < kindness * 0.9
          ? 4
          : roll < kindness * 0.9 + 0.06
            ? 3
            : roll < 0.97
              ? 2
              : 1;
    const pool = rating >= 4 ? POSITIVE : rating === 3 ? MIXED : NEGATIVE;
    out.push({
      id: `rvw_gen_${productId}_${i}`,
      orderId: `ord_gen_${productId}_${i}`,
      userId: `usr_gen_${seed}_${i}`,
      reviewerName: name(seed + i),
      accountAgeDays: 30 + Math.floor(r() * 400),
      productId,
      rating,
      text: pool[Math.floor(r() * pool.length)] ?? null,
      agoMs: Math.floor(r() * maxAgeDays * DAY) + HOUR,
    });
  }
  return out;
}

export function seedReviews(): SeedReview[] {
  const adire = ADIRE.map((r, i) => ({
    ...r,
    id: `rvw_fx_adire_${i + 1}`,
    orderId: `ord_seed_adire_${i + 1}`,
    userId: `usr_seed_adire_${i + 1}`,
    reviewerName: name(i + 3),
    accountAgeDays: 60 + i * 9,
    productId: 'prd_007',
  }));
  const asoEbi = ASO_EBI.map((r, i) => ({
    ...r,
    id: `rvw_fx_asoebi_${i + 1}`,
    orderId: `ord_seed_asoebi_${i + 1}`,
    userId: `usr_seed_asoebi_${i + 1}`,
    reviewerName: name(i + 11),
    accountAgeDays: 90,
    productId: 'prd_013',
  }));
  return [
    ...adire,
    ...asoEbi,
    ...chidiReviews(),
    ...generated('prd_001', 500, 0.95, 101, 300),
    ...generated('prd_002', 60, 0.9, 202),
    ...generated('prd_004', 40, 1, 303),
    ...generated('prd_005', 8, 0.5, 404),
    ...generated('prd_008', 12, 0.85, 505),
    ...generated('prd_014', 25, 0.92, 606),
    ...generated('prd_022', 18, 0.97, 707),
    ...generated('prd_016', 5, 0.8, 808),
    ...generated('prd_003', 4, 0.7, 909),
    ...generated('prd_028', 9, 0.88, 1010),
    ...generated('prd_011', 6, 0.75, 1111),
  ];
}

/**
 * Chidi's own reviews on real fixture orders (`fixtures/refunds.ts`): one published with
 * Adaeze's reply (the "seller replied" notification), one on the order Adaeze refunded (hidden
 * because the order was refunded). His `ord_fx_c_used` order is complete and still waiting.
 */
export function chidiReviews(): SeedReview[] {
  return [
    {
      id: 'rvw_fx_chidi_1',
      orderId: 'ord_fx_c_outside',
      userId: 'usr_chidi',
      reviewerName: 'Chidi N.',
      accountAgeDays: 30,
      productId: 'prd_025',
      rating: 4,
      text: 'The wallpapers look sharp on my phone. A few more colour options would be nice.',
      agoMs: 14 * DAY,
      reply: { text: 'Thanks, Chidi! Three new colourways are on the way.', agoMs: 13 * DAY },
    },
    {
      id: 'rvw_fx_chidi_2',
      orderId: 'ord_fx_c_refunded',
      userId: 'usr_chidi',
      reviewerName: 'Chidi N.',
      accountAgeDays: 30,
      productId: 'prd_030',
      rating: 2,
      text: 'The Notion link asked me to request access, so I couldn’t use it.',
      agoMs: 11 * DAY,
      state: 'hidden_refunded',
    },
  ];
}

/**
 * Badge fixtures. Kola Creates already holds Verified; Beats by Tobi is waiting for an admin;
 * Adaeze meets everything except 90 days on Nexa (advance time 10 days and the nightly job makes
 * her a candidate); Tunde is Tier 0 (identity not met).
 */
export const badgeFixtures = {
  verifiedAwarded: ['kolacreates'],
  verifiedPending: ['beatsbytobi'],
};

/**
 * Sellers the mock has no account for (the generated and hand-written catalogue stores): what
 * the real server would know about them. Accounts (Adaeze, Tunde, Amaka…) use the auth and
 * compliance mocks instead.
 */
export const fixtureSellerFacts: Record<string, { tier: number; joinedAt: string }> = {
  usr_kola: { tier: 1, joinedAt: '2026-06-01T09:00:00Z' },
  usr_tobi: { tier: 1, joinedAt: '2026-07-15T09:00:00Z' },
  usr_funmi: { tier: 0, joinedAt: '2026-11-01T09:00:00Z' },
  usr_zainab: { tier: 1, joinedAt: '2026-11-12T09:00:00Z' },
  usr_emeka: { tier: 0, joinedAt: '2026-11-25T09:00:00Z' },
};
