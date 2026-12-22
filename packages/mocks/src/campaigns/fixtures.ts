import type { CampaignInput, CampaignPlatform, CampaignType } from '@nexa/api-contract';

import { iso, money } from '../earner/shared';
import {
  campaignFeeKobo,
  DAY,
  feeShareKobo,
  HOUR,
  payForViews,
  payOf,
  readPostUrl,
  TYPES,
} from './rules';
import type { BrandRecord, CampaignRecord, SocialRecord, SubmissionRecord } from './server';

/**
 * R14 fixtures, dated from the moment they are made. Owners of all three kinds, live campaigns of
 * every type and platform, every campaign state, and posts in every state but `paid` (that needs
 * a payout). Sign in as Adaeze (owner), Chidi (clipper) or Ngozi (the brand Sabi Sounds, once
 * `brandAccounts` is on).
 */
type NewRecord = (id: string, ownerId: string, input: CampaignInput) => CampaignRecord;
const N = (naira: number) => money(naira * 100);

export function campaignFixtures(now: number, newRecord: NewRecord) {
  const campaigns: Record<string, CampaignRecord> = {};
  const accounts: Record<string, SocialRecord> = {};
  const submissions: Record<string, SubmissionRecord> = {};
  const joined: Record<string, Record<string, number>> = {};

  const add = (
    id: string,
    ownerId: string,
    type: CampaignType,
    startedDaysAgo: number | null,
    endsInDays: number,
    input: Partial<CampaignInput>,
    more: Partial<CampaignRecord> = {},
  ) => {
    const c = newRecord(id, ownerId, {
      type,
      title: '',
      description: '',
      categorySlug: 'design',
      brief: { dos: [], donts: [], caption: null, hashtag: null, mention: null },
      examples: [],
      platforms: ['tiktok'],
      ratePerThousand: null,
      fixedFee: null,
      budget: null,
      minimumViews: TYPES[type].pay === 'per_view' ? 1_000 : null,
      maxPerSubmission: null,
      maxPerCreator: null,
      startsAt: null,
      endsAt: iso(now + endsInDays * DAY),
      eligibility: { minimumLevel: null, minimumFollowers: null, campuses: [] },
      useTrackingLink: false,
      ...input,
    });
    c.createdAt = now - ((startedDaysAgo ?? 0) + 2) * DAY;
    if (startedDaysAgo !== null) {
      const at = now - startedDaysAgo * DAY;
      c.budgetKobo = payOf(c.input).budget;
      c.feeKobo = more.ownerKind === 'nexa' ? 0 : campaignFeeKobo(c.budgetKobo);
      c.fundedAt = at;
      c.liveAt = at;
      c.state = 'live';
    }
    Object.assign(c, more);
    campaigns[id] = c;
    return c;
  };

  // ── Adaeze (sign in 0803 123 4567): one campaign in every owner state ─────
  add(
    'cmp_fx_adaeze_clip',
    'usr_adaeze',
    'clipping',
    6,
    20,
    {
      title: 'Clip my design course',
      description:
        'Turn my lessons into short clips that make people want to learn design. Pick the moment that made you say “ah, that’s how it’s done”.',
      brief: {
        dos: [
          'Keep clips between 15 and 60 seconds',
          'Start with the most useful moment',
          'Add captions people can read without sound',
        ],
        donts: ['Don’t change what I say', 'Don’t promise anyone income'],
        caption: null,
        hashtag: '#AdaezeTeaches',
        mention: '@adaezeprints',
      },
      examples: [
        {
          title: 'A clip I liked',
          url: 'https://www.tiktok.com/@adaezeprints/video/7300000000000000001',
        },
      ],
      platforms: ['tiktok', 'instagram', 'youtube'],
      ratePerThousand: N(500),
      budget: N(200_000),
      maxPerSubmission: N(20_000),
      maxPerCreator: N(40_000),
    },
    {
      assets: [
        {
          id: 'ast_fx_1',
          kind: 'link',
          title: 'Lesson 1: colour in 10 minutes',
          url: 'https://youtube.com/watch?v=lesson1design',
          sizeBytes: null,
        },
        {
          id: 'ast_fx_2',
          kind: 'link',
          title: 'Lesson 4: a flyer from start to finish',
          url: 'https://youtube.com/watch?v=lesson4design',
          sizeBytes: null,
        },
      ],
    },
  );
  const planner: Partial<CampaignInput> = {
    title: 'Budget planner launch',
    description:
      'Show how you use the budget planner in your own week. Honest and relaxed, like telling a friend.',
    categorySlug: 'business',
    brief: {
      dos: ['Show the planner on your screen or printed', 'Say one thing it helped you with'],
      donts: ['Don’t show your real bank balance'],
      caption: 'Get the planner on Nexa Hub',
      hashtag: '#PlanWithAdaeze',
      mention: null,
    },
    platforms: ['tiktok', 'instagram'],
    fixedFee: N(5_000),
    budget: N(60_000),
  };
  add('cmp_fx_adaeze_funding', 'usr_adaeze', 'ugc_fixed', null, 30, planner, {
    state: 'awaiting_funding',
    fundBy: now + 12 * DAY,
    fundRound: 1,
    createdAt: now - 1.5 * DAY,
  });
  add(
    'cmp_fx_adaeze_changes',
    'usr_adaeze',
    'ugc_views',
    null,
    30,
    {
      ...planner,
      title: 'Show your workspace',
      fixedFee: null,
      minimumViews: 1_000,
      ratePerThousand: N(800),
      maxPerSubmission: N(16_000),
      budget: N(80_000),
    },
    {
      reviewNote: 'Please say which template people should show, and add one example video.',
      createdAt: now - 3 * DAY,
    },
  );
  add(
    'cmp_fx_adaeze_review',
    'usr_adaeze',
    'ugc_fixed',
    null,
    40,
    { ...planner, title: 'Before and after flyers', categorySlug: 'design', budget: N(100_000) },
    { state: 'in_review', createdAt: now - 0.5 * DAY },
  );
  add(
    'cmp_fx_adaeze_rejected',
    'usr_adaeze',
    'ugc_fixed',
    null,
    25,
    { ...planner, title: 'Win a phone with my planner' },
    {
      state: 'rejected',
      reviewNote: 'Giveaways that ask people for their details can’t run on Nexa.',
      createdAt: now - 9 * DAY,
    },
  );

  // ── Other owners: every type, every platform ──────────────────────────────
  add('cmp_fx_kemi_ugc', 'usr_kemi', 'ugc_views', 3, 25, {
    title: 'Style our ankara wrap dress',
    description:
      'Make your own video wearing or styling the wrap dress. Your look, your words, your music.',
    categorySlug: 'fashion',
    brief: {
      dos: ['Show the full dress at least once', 'Film in daylight if you can'],
      donts: ['No other brands in the video'],
      caption: null,
      hashtag: '#KemiThreads',
      mention: '@kemithreads',
    },
    platforms: ['tiktok', 'instagram'],
    ratePerThousand: N(1_200),
    budget: N(300_000),
    maxPerSubmission: N(30_000),
    maxPerCreator: N(60_000),
    eligibility: { minimumLevel: null, minimumFollowers: 1_000, campuses: [] },
  });
  add(
    'cmp_fx_nexa_fixed',
    'nexa',
    'ugc_fixed',
    10,
    30,
    {
      title: 'Your first sale story',
      description: 'Tell people how you made your first sale on Nexa Hub, in under a minute.',
      categorySlug: 'business',
      brief: {
        dos: ['Say what you sell and who bought it first', 'Speak in any language you like'],
        donts: ['Don’t show a buyer’s name or number'],
        caption: null,
        hashtag: '#SoldOnNexa',
        mention: null,
      },
      platforms: ['tiktok', 'youtube', 'x'],
      fixedFee: N(10_000),
      budget: N(500_000),
      maxPerCreator: N(20_000),
    },
    { ownerKind: 'nexa', ownerName: 'Nexa Hub' },
  );
  add(
    'cmp_fx_brand_x',
    'usr_ngozi',
    'clipping',
    2,
    14,
    {
      title: 'Clip the Sabi Sounds sessions',
      description: 'Cut our live studio sessions into clips for X. Music fans first.',
      categorySlug: 'music',
      brief: {
        dos: ['Keep the artist’s name on screen', 'Use the original sound'],
        donts: ['No remixes'],
        caption: null,
        hashtag: '#SabiSounds',
        mention: '@sabisounds',
      },
      platforms: ['x', 'youtube'],
      ratePerThousand: N(350),
      budget: N(150_000),
      maxPerSubmission: N(10_000),
      eligibility: { minimumLevel: 'silver', minimumFollowers: null, campuses: [] },
    },
    {
      ownerKind: 'brand',
      ownerName: 'Sabi Sounds',
      assets: [
        {
          id: 'ast_fx_3',
          kind: 'link',
          title: 'Session 12, full video',
          url: 'https://youtube.com/watch?v=sabisession12',
          sizeBytes: null,
        },
      ],
    },
  );
  add(
    'cmp_fx_tobi_full',
    'usr_tobi',
    'clipping',
    8,
    12,
    {
      title: 'Clip my beat-making streams',
      description: 'Short clips of the moment a beat comes together.',
      categorySlug: 'music',
      brief: {
        dos: ['End on the finished beat'],
        donts: [],
        caption: null,
        hashtag: '#BeatsByTobi',
        mention: null,
      },
      platforms: ['tiktok', 'youtube'],
      ratePerThousand: N(400),
      budget: N(50_000),
      maxPerSubmission: N(20_000),
    },
    {
      state: 'budget_exhausted',
      exhaustedTold: true,
      lowTold: true,
      assets: [
        {
          id: 'ast_fx_4',
          kind: 'link',
          title: 'Stream 7',
          url: 'https://youtube.com/watch?v=tobistream7',
          sizeBytes: null,
        },
      ],
    },
  );
  add(
    'cmp_fx_kola_paused',
    'usr_kola',
    'ugc_fixed',
    5,
    20,
    { ...planner, title: 'Rate my logo pack', categorySlug: 'design', budget: N(90_000) },
    { state: 'paused', pausedBy: 'owner' },
  );
  add(
    'cmp_fx_zainab_ended',
    'usr_zainab',
    'ugc_fixed',
    30,
    -2,
    { ...planner, title: 'Read a page of my book', categorySlug: 'books', budget: N(70_000) },
    { state: 'ended' },
  );

  add(
    'cmp_fx_kola_ended',
    'usr_kola',
    'ugc_views',
    20,
    -1,
    {
      title: 'Show your logo before and after',
      description: 'Film how your page looked before and after a new logo. Honest reactions only.',
      brief: {
        dos: ['Show both logos on screen'],
        donts: [],
        caption: null,
        hashtag: '#KolaLogos',
        mention: null,
      },
      platforms: ['tiktok', 'youtube'],
      ratePerThousand: N(600),
      budget: N(120_000),
      maxPerSubmission: N(15_000),
    },
    { state: 'ended' },
  );
  add(
    'cmp_fx_adaeze_settled',
    'usr_adaeze',
    'clipping',
    40,
    -18,
    {
      title: 'Clip my logo lessons',
      description: 'Short clips from my three logo lessons, for people starting out.',
      brief: {
        dos: ['Show the finished logo'],
        donts: [],
        caption: null,
        hashtag: '#AdaezeTeaches',
        mention: null,
      },
      platforms: ['tiktok', 'youtube'],
      ratePerThousand: N(500),
      budget: N(80_000),
      maxPerSubmission: N(20_000),
    },
    {
      state: 'settled',
      assets: [
        {
          id: 'ast_fx_5',
          kind: 'link',
          title: 'Logo lesson 1',
          url: 'https://youtube.com/watch?v=logolesson1',
          sizeBytes: null,
        },
      ],
    },
  );
  // Two Nexa campaigns: one waiting for a second admin, and the live one above.
  add(
    'cmp_fx_nexa_new',
    'nexa',
    'ugc_views',
    null,
    30,
    {
      title: 'Your week on Nexa Hub',
      description: 'Show one thing you sold, learned or bought on Nexa Hub this week.',
      categorySlug: 'business',
      brief: {
        dos: ['Show your screen or the product'],
        donts: [],
        caption: null,
        hashtag: '#MyNexaWeek',
        mention: null,
      },
      platforms: ['tiktok', 'instagram'],
      ratePerThousand: N(700),
      budget: N(200_000),
      maxPerSubmission: N(20_000),
    },
    {
      ownerKind: 'nexa',
      ownerName: 'Nexa Hub',
      state: 'in_review',
      proposedBy: { id: 'adm_femi', name: 'Femi Ojo', role: 'finance' },
      proposalKey: 'fixture-nexa-week',
      createdAt: now - 5 * HOUR,
    },
  );

  // ── Social accounts ───────────────────────────────────────────────────────
  const account = (
    id: string,
    userId: string,
    platform: CampaignPlatform,
    handle: string,
    followers: number | null,
    more: Partial<SocialRecord> = {},
  ) => {
    accounts[id] = {
      id,
      userId,
      platform,
      handle,
      status: 'verified',
      code: null,
      codeExpiresAt: null,
      note: null,
      followers,
      verifiedAt: now - 12 * DAY,
      createdAt: now - 13 * DAY,
      ...more,
    };
  };
  const notYet = { verifiedAt: null };
  account('soc_fx_chidi_tt', 'usr_chidi', 'tiktok', 'chidi.cuts', 8_200);
  account('soc_fx_chidi_ig', 'usr_chidi', 'instagram', 'chidi.cuts', 640, {
    createdAt: now - 12.5 * DAY,
  });
  account('soc_fx_chidi_yt', 'usr_chidi', 'youtube', 'chidicuts', null, {
    ...notYet,
    status: 'checking',
    code: 'NEXA-7QK2M',
    createdAt: now - 2 * HOUR,
  });
  account('soc_fx_chidi_x', 'usr_chidi', 'x', 'chidicuts', null, {
    ...notYet,
    status: 'failed',
    note: 'We couldn’t find the code in your bio. Get a new one and try again.',
    createdAt: now - DAY,
  });
  account('soc_fx_tobi', 'usr_tobi', 'tiktok', 'beatsbytobi', 21_400);
  account('soc_fx_zainab', 'usr_zainab', 'instagram', 'zainabwrites', 5_300);
  account('soc_fx_funmi', 'usr_funmi', 'tiktok', 'funmifit', 1_900);
  account('soc_fx_emeka', 'usr_emeka', 'youtube', 'emekaclips', 12_000);

  // ── Posts ─────────────────────────────────────────────────────────────────
  let n = 0;
  const post = (
    id: string,
    campaignId: string,
    accountId: string,
    hoursAgo: number,
    state: SubmissionRecord['state'],
    more: Partial<SubmissionRecord> = {},
  ) => {
    const a = accounts[accountId]!;
    const c = campaigns[campaignId]!;
    n += 1;
    const url = {
      tiktok: `https://www.tiktok.com/@${a.handle}/video/73100000000000000${n + 10}`,
      instagram: `https://www.instagram.com/reel/Cfx${n}Reel00${n}`,
      youtube: `https://www.youtube.com/shorts/fx${n}Short0${n}`,
      x: `https://x.com/${a.handle}/status/17300000000000000${n + 10}`,
    }[a.platform];
    const link = readPostUrl(url)!;
    const submittedAt = now - hoursAgo * HOUR;
    const postedAt = submittedAt - HOUR;
    const approved = ['approved_tracking', 'views_locked', 'earnings_pending', 'not_qualified'];
    const wasApproved = approved.includes(state) || state === 'voided';
    const locksAt = wasApproved ? postedAt + 7 * DAY : null;
    const reserving = state === 'approved_tracking' || state === 'views_locked';
    const events: SubmissionRecord['events'] = [
      { at: submittedAt, label: 'Submitted', detail: `From @${a.handle}` },
    ];
    if (wasApproved)
      events.push({ at: submittedAt + 5 * HOUR, label: 'Approved', detail: 'Views are counting' });
    if (locksAt && state !== 'approved_tracking' && state !== 'voided')
      events.push({ at: locksAt, label: 'Views locked', detail: 'Nexa checks them next' });
    // Checked posts: the views are given, the pay comes from the same rule as the server's.
    const checked: Partial<SubmissionRecord> = {};
    if (state === 'earnings_pending' || state === 'not_qualified') {
      const result = payForViews(c.input, more.finalViews ?? null, payOf(c.input).perPost);
      const checkedAt = more.checkedAt!;
      checked.payKobo = result.payKobo;
      checked.payNote = result.note;
      if (result.payKobo) checked.heldUntil = checkedAt + 3 * DAY;
      c.spentKobo += result.payKobo;
      events.push({ at: checkedAt, label: 'Views checked', detail: result.note });
    }
    if (state === 'voided')
      events.push({
        at: submittedAt + 30 * HOUR,
        label: 'Cancelled by Nexa',
        detail: more.rejection?.message ?? '',
      });
    if (state === 'rejected')
      events.push({
        at: submittedAt + 9 * HOUR,
        label: 'Rejected by the owner',
        detail: more.rejection?.message ?? '',
      });
    if (state === 'escalated')
      events.push({
        at: submittedAt + 48 * HOUR,
        label: 'Sent to Nexa',
        detail: 'The owner didn’t decide in time, so Nexa will.',
      });
    submissions[id] = {
      id,
      campaignId,
      userId: a.userId,
      accountId,
      platform: a.platform,
      handle: a.handle,
      followers: a.followers,
      url,
      urlKey: link.key,
      urlHandle: link.handle,
      caption:
        `Watch to the end ${c.input.brief.hashtag ?? ''} ${c.input.brief.mention ?? ''}`.trim(),
      postedAt,
      submittedAt,
      decideBy: submittedAt + 48 * HOUR,
      reminded: hoursAgo >= 36,
      state,
      reservedKobo: reserving ? payOf(c.input).perPost : 0,
      locksAt,
      rejection: null,
      disputeBy: more.rejection?.by === 'owner' ? submittedAt + 9 * HOUR + 3 * DAY : null,
      events,
      key: null,
      version: 1,
      ...checked,
      ...more,
    };
    (joined[campaignId] ??= {})[a.userId] = submittedAt - DAY;
  };
  // Adaeze's queue: two waiting (one close to its deadline), one approved, rejected, with Nexa.
  post('sub_fx_chidi_live', 'cmp_fx_adaeze_clip', 'soc_fx_chidi_tt', 72, 'approved_tracking');
  post('sub_fx_tobi_wait', 'cmp_fx_adaeze_clip', 'soc_fx_tobi', 8, 'pending_owner');
  post('sub_fx_zainab_wait', 'cmp_fx_adaeze_clip', 'soc_fx_zainab', 41, 'pending_owner', {
    caption: 'Colour theory in one minute #AdaezeTeaches',
  });
  post('sub_fx_funmi_no', 'cmp_fx_adaeze_clip', 'soc_fx_funmi', 50, 'rejected', {
    rejection: {
      reason: 'missing_requirement',
      message: 'Please add the hashtag and post again.',
      by: 'owner',
    },
  });
  post('sub_fx_emeka_nexa', 'cmp_fx_adaeze_clip', 'soc_fx_emeka', 60, 'escalated');
  // Chidi's other posts.
  post('sub_fx_chidi_wait', 'cmp_fx_kemi_ugc', 'soc_fx_chidi_tt', 5, 'pending_owner');
  post('sub_fx_chidi_no', 'cmp_fx_nexa_fixed', 'soc_fx_chidi_tt', 96, 'rejected', {
    rejection: {
      reason: 'wrong_content',
      message: 'We need your own first sale story, not a clip of someone else’s.',
      by: 'owner',
    },
  });
  post('sub_fx_chidi_nexa', 'cmp_fx_tobi_full', 'soc_fx_chidi_tt', 55, 'escalated');
  post('sub_fx_chidi_back', 'cmp_fx_nexa_fixed', 'soc_fx_chidi_tt', 120, 'withdrawn', {
    events: [
      { at: now - 120 * HOUR, label: 'Submitted', detail: 'From @chidi.cuts' },
      { at: now - 119 * HOUR, label: 'Withdrawn', detail: null },
    ] as SubmissionRecord['events'],
  });
  // Tobi's budget: 2 × ₦20,000 reserved of ₦50,000, so one more full payout doesn't fit.
  post('sub_fx_funmi_full', 'cmp_fx_tobi_full', 'soc_fx_funmi', 90, 'approved_tracking');
  post('sub_fx_emeka_full', 'cmp_fx_tobi_full', 'soc_fx_emeka', 100, 'approved_tracking');

  // Part B: locked views, a hold, a rejection to dispute, and a campaign that closed.
  post('sub_fx_chidi_locked', 'cmp_fx_kola_ended', 'soc_fx_chidi_tt', 8 * 24, 'views_locked');
  post('sub_fx_emeka_hold', 'cmp_fx_kola_ended', 'soc_fx_emeka', 9 * 24, 'earnings_pending', {
    finalViews: 18_250,
    checkedAt: now - DAY,
  });
  post('sub_fx_funmi_locked', 'cmp_fx_zainab_ended', 'soc_fx_funmi', 9 * 24, 'views_locked');
  post('sub_fx_chidi_dispute', 'cmp_fx_kola_paused', 'soc_fx_chidi_tt', 20, 'rejected', {
    rejection: {
      reason: 'low_quality',
      message: 'The sound is too low to use.',
      by: 'owner',
    },
  });
  post('sub_fx_tobi_nexa', 'cmp_fx_nexa_fixed', 'soc_fx_tobi', 10, 'pending_owner');
  const old = 'cmp_fx_adaeze_settled';
  post('sub_fx_chidi_done', old, 'soc_fx_chidi_tt', 36 * 24, 'earnings_pending', {
    finalViews: 23_400,
    checkedAt: now - 27 * DAY,
  });
  post('sub_fx_tobi_done', old, 'soc_fx_tobi', 34 * 24, 'earnings_pending', {
    finalViews: 41_800,
    checkedAt: now - 26 * DAY,
  });
  post('sub_fx_funmi_low', old, 'soc_fx_funmi', 33 * 24, 'not_qualified', {
    finalViews: 720,
    checkedAt: now - 25 * DAY,
  });
  post('sub_fx_emeka_void', old, 'soc_fx_emeka', 32 * 24, 'voided', {
    rejection: {
      reason: null,
      message: 'The post was taken down before the views locked.',
      by: 'nexa',
    },
  });
  const closed = campaigns[old]!;
  closed.settledAt = now - 18 * DAY;
  closed.refundBudgetKobo = closed.budgetKobo - closed.spentKobo;
  closed.refundFeeKobo = feeShareKobo(closed.feeKobo, closed.refundBudgetKobo, closed.budgetKobo);

  const brands: Record<string, BrandRecord> = {};
  const brand = (userId: string, b: Omit<BrandRecord, 'userId' | 'note' | 'version'>) => {
    brands[userId] = { userId, note: null, version: 1, ...b };
  };
  brand('usr_ngozi', {
    state: 'approved',
    name: 'Sabi Sounds',
    website: 'https://sabisounds.example',
    about: 'A Lagos studio that films live sessions with new artists.',
    contactName: 'Ngozi Eze',
    contactRole: 'Marketing lead',
    cacNumber: 'RC1482233',
    appliedAt: now - 20 * DAY,
  });
  brand('usr_fx_brand2', {
    state: 'pending',
    name: 'Fresh Pot Foods',
    website: null,
    about: 'Ready-to-cook soup kits sold in shops around Ibadan.',
    contactName: 'Sade Cole',
    contactRole: 'Founder',
    cacNumber: 'BN3301922',
    appliedAt: now - 7 * HOUR,
  });

  return { campaigns, accounts, submissions, joined, brands };
}
