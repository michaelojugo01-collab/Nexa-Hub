import type {
  CampaignEstimateRequest,
  CampaignFieldProblem,
  CampaignInput,
  CampaignPlatform,
  CampaignQuote,
  CampaignState,
  CampaignType,
  PaymentMethod,
  SubmissionRejectReason,
  SubmissionState,
} from '@nexa/api-contract';

import { money, naira } from '../earner/shared';

/**
 * R14 rules (docs/r14-spec.md). SERVER SIDE ONLY: the app never sees these numbers except in
 * sentences and amounts the server sends. Every number is a DEFAULT, NOT FINAL.
 */
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const CAMPAIGN_RULES = {
  /** D2: on top of the budget, paid by the owner. Never taken from clippers' rates. */
  feePercent: 10,
  /** D4 */
  viewWindowDays: 7,
  /** D4 */
  holdDays: 3,
  /** Part B: an insights screenshot after the views lock; an owner's rejection disputed. */
  insightsHours: 72,
  disputeDays: 3,
  maximumImageBytes: 10 * 1024 * 1024,
  /** Nexa's own campaigns, from the marketing budget, per Lagos month: where it starts. A
   * super-admin changes it in the admin panel, up to the highest limit (a guard against typos). */
  nexaMonthlyKobo: 100_000_000,
  nexaMonthlyMaximumKobo: 10_000_000_000,
  /** D5 */
  approvalHours: 48,
  reminderHours: 36,
  /** D6, D7 */
  minimumBudgetKobo: 5_000_000,
  minimumRateKobo: 5_000,
  maximumRateKobo: 500_000,
  minimumFixedFeeKobo: 200_000,
  /** D8: the total (budget + fee) a card or USSD may pay. */
  cardLimitKobo: 20_000_000,
  /** D12 */
  submitWithinHours: 24,
  /** D13 */
  maximumDays: 90,
  fundWithinDays: 14,
  codeMinutes: 30,
  maximumAssets: 10,
  maximumVideoBytes: 200 * 1024 * 1024,
  lowBudgetPercent: 20,
  defaultMinimumViews: 1_000,
} as const;

export const TYPES: Record<
  CampaignType,
  { label: string; description: string; pay: 'per_view' | 'fixed' }
> = {
  clipping: {
    label: 'Clipping',
    description: 'People cut your videos into short clips. You pay per 1,000 views.',
    pay: 'per_view',
  },
  ugc_views: {
    label: 'Original videos, paid by views',
    description: 'People make their own videos about you. You pay per 1,000 views.',
    pay: 'per_view',
  },
  ugc_fixed: {
    label: 'Original videos, fixed fee',
    description: 'People make their own videos about you. You pay one fee per approved video.',
    pay: 'fixed',
  },
};

export const PLATFORMS: Record<
  CampaignPlatform,
  { label: string; postExample: string; profileExample: string }
> = {
  tiktok: {
    label: 'TikTok',
    postExample: 'https://www.tiktok.com/@you/video/7301234567890123456',
    profileExample: 'https://www.tiktok.com/@you',
  },
  instagram: {
    label: 'Instagram Reels',
    postExample: 'https://www.instagram.com/reel/C1a2B3c4D5e',
    profileExample: 'https://www.instagram.com/you',
  },
  youtube: {
    label: 'YouTube Shorts',
    postExample: 'https://www.youtube.com/shorts/a1B2c3D4e5F',
    profileExample: 'https://www.youtube.com/@you',
  },
  x: {
    label: 'X',
    postExample: 'https://x.com/you/status/1734567890123456789',
    profileExample: 'https://x.com/you',
  },
};

export const REJECT_REASONS: Record<SubmissionRejectReason, string> = {
  missing_requirement: 'A requirement is missing',
  wrong_content: 'Not what the brief asked for',
  low_quality: 'The sound or picture isn’t clear enough',
  brand_unsafe: 'Not right for the brand',
  not_original: 'Not original',
  other: 'Something else',
};

/** Approved with the plan (2026-12-22). A word check only catches the obvious; people read the rest. */
export const BLOCKED_TOPICS: { label: string; words: RegExp }[] = [
  {
    label: 'investment, forex, crypto signals or “double your money” schemes',
    words:
      /\b(forex|crypto signals?|trading signals?|double your (money|cash)|money doubling|ponzi|guaranteed returns?|invest(ment)? scheme)\b/i,
  },
  { label: 'betting', words: /\b(betting|sports? ?bet|bet ?slip|sure odds|casino|jackpot)\b/i },
  {
    label: 'giveaways that ask for money or personal details',
    words: /\b(pay to (win|claim)|send (your )?(bvn|nin|otp|pin)|activation fee)\b/i,
  },
  { label: 'loan apps', words: /\b(loan app|instant loans?|quick loans?|payday loans?)\b/i },
  {
    label: 'political campaigns',
    words: /\b(vote for|election campaign|governorship|presidential candidate)\b/i,
  },
  {
    label: 'miracle cures, unapproved medicines or skin bleaching',
    words: /\b(miracle cure|cures? (hiv|cancer|diabetes)|bleaching cream|skin bleaching)\b/i,
  },
  {
    label: 'alcohol, tobacco or vapes',
    words: /\b(vapes?|cigarettes?|tobacco|shisha|vodka|whiske?y)\b/i,
  },
  { label: 'adult services', words: /\b(escort|hook ?ups?|adult content|onlyfans)\b/i },
  {
    label: 'visa or job-offer schemes',
    words: /\b(guaranteed visa|visa sponsorship|japa agent|work abroad agent)\b/i,
  },
  {
    label: 'exam malpractice',
    words: /\b((exam|waec|jamb|neco) (expo|runs)|leaked (exam|questions?))\b/i,
  },
  {
    label: 'fake followers or engagement',
    words: /\b(buy (followers|likes|views)|fake followers|engagement pods?)\b/i,
  },
];
/** Listed to owners with the others; only a person can judge it. */
export const IMPERSONATION_TOPIC = 'pretending to be another person or brand';

export const blockedTopicIn = (text: string) =>
  BLOCKED_TOPICS.find((t) => t.words.test(text))?.label ?? null;

/** Once funded, the public can open the campaign (list: live only). */
export const PUBLIC_STATES: CampaignState[] = [
  'live',
  'paused',
  'budget_exhausted',
  'ended',
  'settled',
];

export const CAMPAIGN_STATE_LABEL: Record<CampaignState, string> = {
  draft: 'Draft',
  in_review: 'In review',
  rejected: 'Rejected',
  awaiting_funding: 'Waiting for payment',
  scheduled: 'Scheduled',
  live: 'Live',
  paused: 'Paused',
  budget_exhausted: 'Budget committed',
  ended: 'Ended',
  settled: 'Settled',
};

export const SUBMISSION_STATE_LABEL: Record<SubmissionState, string> = {
  submitted: 'Checking',
  pending_owner: 'Waiting for the owner',
  approved_tracking: 'Approved, counting views',
  rejected: 'Rejected',
  escalated: 'With Nexa',
  withdrawn: 'Withdrawn',
  views_locked: 'Views locked',
  verified: 'Views checked',
  not_qualified: 'Below the minimum',
  earnings_pending: 'On hold',
  paid: 'Paid',
  voided: 'Cancelled',
};

/** States whose reservation still counts against the budget. */
export const RESERVING: SubmissionState[] = [
  'approved_tracking',
  'views_locked',
  'verified',
  'earnings_pending',
];
export const WAITING: SubmissionState[] = ['submitted', 'pending_owner', 'escalated'];

// ── Money ───────────────────────────────────────────────────────────────────

/** The fee on top of a budget, whole kobo, rounded to the nearest. */
export const campaignFeeKobo = (budgetKobo: number) =>
  Math.round((budgetKobo * CAMPAIGN_RULES.feePercent) / 100);

type PayInput = Pick<
  CampaignInput,
  'type' | 'budget' | 'ratePerThousand' | 'fixedFee' | 'maxPerSubmission' | 'maxPerCreator'
>;

/** What one post pays at most, one creator at most, and the advertised rate (0 = not set). */
export function payOf(i: PayInput) {
  const budget = i.budget?.amountKobo ?? 0;
  const fixed = TYPES[i.type].pay === 'fixed';
  const rate = (fixed ? i.fixedFee : i.ratePerThousand)?.amountKobo ?? 0;
  const perPost = fixed ? rate : (i.maxPerSubmission?.amountKobo ?? 0);
  const perCreator = i.maxPerCreator?.amountKobo ?? budget;
  return { fixed, budget, rate, perPost, perCreator };
}

/**
 * What a checked post earns: rate × views / 1,000 rounded down, never above its reservation
 * (the most per post, or less when the creator is near their own cap). Below the minimum: ₦0.
 */
export function payForViews(i: CampaignInput, views: number | null, reservedKobo: number) {
  const p = payOf(i);
  if (p.fixed) return { payKobo: reservedKobo, note: 'The fee for one approved video.' };
  const n = views ?? 0;
  const seen = `${n.toLocaleString('en-NG')} checked view${n === 1 ? '' : 's'}`;
  if (n < (i.minimumViews ?? 0))
    return {
      payKobo: 0,
      note: `${seen}. This campaign pays from ${i.minimumViews!.toLocaleString('en-NG')} views.`,
    };
  const earned = Number((BigInt(p.rate) * BigInt(n)) / 1_000n);
  const at = `${seen} at ${naira(p.rate)} per 1,000 views`;
  return earned > reservedKobo
    ? { payKobo: reservedKobo, note: `${at}, up to the most this post could earn.` }
    : { payKobo: earned, note: earned ? `${at}.` : `${seen}, too few to earn.` };
}

/** The fee that goes back with an unused budget: the same share, rounded down (D3). */
export const feeShareKobo = (feeKobo: number, unusedKobo: number, budgetKobo: number) =>
  budgetKobo > 0
    ? Number((BigInt(feeKobo) * BigInt(Math.max(0, unusedKobo))) / BigInt(budgetKobo))
    : 0;

const compact = (n: number) =>
  n >= 1_000_000
    ? `${(Math.floor(n / 100_000) / 10).toLocaleString('en-NG')}M`
    : n >= 1_000
      ? `${Math.floor(n / 1_000).toLocaleString('en-NG')}K`
      : String(n);

const whole = (kobo: number) => Number.isSafeInteger(kobo) && kobo > 0 && kobo % 100 === 0;

/** Every problem with the money part, in words, by field. */
export function moneyProblems(i: PayInput): CampaignFieldProblem[] {
  const r = CAMPAIGN_RULES;
  const p = payOf(i);
  const out: CampaignFieldProblem[] = [];
  const add = (field: string, message: string) => out.push({ field, message });
  if (p.fixed) {
    if (!whole(p.rate) || p.rate < r.minimumFixedFeeKobo)
      add('fixedFee', `The fee per video is at least ${naira(r.minimumFixedFeeKobo)}.`);
  } else {
    if (!whole(p.rate) || p.rate < r.minimumRateKobo || p.rate > r.maximumRateKobo)
      add(
        'ratePerThousand',
        `Pay between ${naira(r.minimumRateKobo)} and ${naira(r.maximumRateKobo)} per 1,000 views.`,
      );
    if (!whole(p.perPost)) add('maxPerSubmission', 'Set the most one post can earn.');
    else if (p.rate && p.perPost < p.rate)
      add('maxPerSubmission', `The most per post is at least ${naira(p.rate)}, your rate.`);
  }
  if (!whole(p.budget) || p.budget < r.minimumBudgetKobo)
    add('budget', `Budgets start at ${naira(r.minimumBudgetKobo)}.`);
  else if (p.perPost > p.budget)
    add(p.fixed ? 'fixedFee' : 'maxPerSubmission', 'One post can’t earn more than the budget.');
  if (i.maxPerCreator && (!whole(p.perCreator) || p.perCreator < p.perPost))
    add('maxPerCreator', 'The most per creator is at least the most per post.');
  return out;
}

export const cardAllowed = (totalKobo: number) => totalKobo <= CAMPAIGN_RULES.cardLimitKobo;

export function quoteOf(i: PayInput, feeFree = false): CampaignQuote {
  const p = payOf(i);
  const budget = Number.isSafeInteger(p.budget) && p.budget > 0 ? p.budget : 0;
  const fee = feeFree ? 0 : campaignFeeKobo(budget);
  const total = budget + fee;
  const views = !p.fixed && p.rate > 0 && budget > 0 ? Math.floor((budget * 1_000) / p.rate) : null;
  const posts = p.perPost > 0 && budget > 0 ? Math.floor(budget / p.perPost) : null;
  const videos = `${(posts ?? 0).toLocaleString('en-NG')} video${posts === 1 ? '' : 's'}`;
  const methods: PaymentMethod[] = cardAllowed(total)
    ? ['card', 'bank_transfer', 'ussd']
    : ['bank_transfer'];
  return {
    budget: money(budget),
    fee: money(fee),
    feeLabel: feeFree ? 'No fee' : `${CAMPAIGN_RULES.feePercent}% of the budget`,
    total: money(total),
    estimatedViews: views,
    reachLabel: views ? `About ${compact(views)} views at this budget` : null,
    fullPayoutsLabel: posts
      ? p.fixed
        ? `Pays for ${videos}`
        : `Room for ${videos} at the full payout`
      : null,
    paymentMethods: methods,
    paymentNote: cardAllowed(total)
      ? null
      : `Campaigns over ${naira(CAMPAIGN_RULES.cardLimitKobo)} are paid by bank transfer.`,
    problems: moneyProblems(i),
  };
}

export const estimateInput = (b: Partial<CampaignEstimateRequest>): PayInput => ({
  type: b.type ?? 'clipping',
  budget: b.budget ?? null,
  ratePerThousand: b.ratePerThousand ?? null,
  fixedFee: b.fixedFee ?? null,
  maxPerSubmission: b.maxPerSubmission ?? null,
  maxPerCreator: b.maxPerCreator ?? null,
});

// ── Links ───────────────────────────────────────────────────────────────────

/** "@You", "you", "https://tiktok.com/@you" → "you"; null when it can't be a handle. */
export function cleanHandle(raw: string): string | null {
  const last = raw.trim().replace(/\/+$/, '').split(/[/]/).at(-1) ?? '';
  const handle = last.split('?')[0]!.replace(/^@/, '').toLowerCase();
  return /^[a-z0-9._-]{2,60}$/.test(handle) ? handle : null;
}

export const profileUrl = (platform: CampaignPlatform, handle: string) =>
  PLATFORMS[platform].profileExample.replace(/you$/, handle);

const POST_PATTERNS: { platform: CampaignPlatform; re: RegExp; handle?: number; id: number }[] = [
  {
    platform: 'tiktok',
    re: /^https:\/\/(?:www\.|m\.)?tiktok\.com\/@([\w.-]+)\/video\/(\d{8,25})/i,
    handle: 1,
    id: 2,
  },
  {
    platform: 'tiktok',
    re: /^https:\/\/(?:vm|vt)\.tiktok\.com\/([A-Za-z0-9]{6,20})/i,
    id: 1,
  },
  {
    platform: 'instagram',
    re: /^https:\/\/(?:www\.)?instagram\.com\/(?:([\w.]+)\/)?reels?\/([\w-]{6,20})/i,
    handle: 1,
    id: 2,
  },
  {
    platform: 'youtube',
    re: /^https:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([\w-]{8,15})/i,
    id: 1,
  },
  {
    platform: 'x',
    re: /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w+)\/status\/(\d{8,25})/i,
    handle: 1,
    id: 2,
  },
];

/** Reads a post link's SHAPE only. Nothing is opened or scraped. */
export function readPostUrl(url: string) {
  for (const p of POST_PATTERNS) {
    const m = p.re.exec(url.trim());
    if (!m) continue;
    const handle = p.handle ? (m[p.handle]?.toLowerCase() ?? null) : null;
    return { platform: p.platform, handle, key: `${p.platform}:${m[p.id]}` };
  }
  return null;
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * PRETEND view growth for the mock: fast at first, then flat. The real server has no count until
 * the ViewVerifier's provider or a person supplies one.
 */
export function pretendViews(id: string, postedAt: number, until: number) {
  const final = 3_000 + (hash(id) % 57_000);
  const days = Math.max(0, until - postedAt) / DAY;
  return Math.floor(final * (1 - Math.exp(-days / 2)));
}

export const newCode = (seed: number) => {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let x = (seed * 48_271 + 11) % 2_147_483_647;
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[x % chars.length];
    x = (x * 48_271 + 7) % 2_147_483_647;
  }
  return `NEXA-${out}`;
};

export const when = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ms);
export const day = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    day: 'numeric',
    month: 'short',
  }).format(ms);
