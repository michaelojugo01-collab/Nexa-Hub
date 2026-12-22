import type { AdminActor, AmbassadorCampus, Me } from '@nexa/api-contract';

import type { MockReferralServer, MockReferralServerOptions, ReferralRecord } from './server';
import { monthKey, monthStart, shiftMonth } from './rules';

/**
 * R8 demo history (PLACEHOLDER data). Loaded by the app and the shared mock server only
 * (`seedReferrals`); tests start empty unless they opt in. Dates are relative to now.
 */

/** Decision 17: a placeholder campus list until R7 builds campuses. */
export const CAMPUSES: AmbassadorCampus[] = [
  { id: 'cmp_unilag', name: 'University of Lagos', shortName: 'UNILAG' },
  { id: 'cmp_ui', name: 'University of Ibadan', shortName: 'UI' },
  { id: 'cmp_oau', name: 'Obafemi Awolowo University', shortName: 'OAU' },
  { id: 'cmp_unn', name: 'University of Nigeria, Nsukka', shortName: 'UNN' },
  { id: 'cmp_abu', name: 'Ahmadu Bello University', shortName: 'ABU' },
  { id: 'cmp_uniben', name: 'University of Benin', shortName: 'UNIBEN' },
  { id: 'cmp_lasu', name: 'Lagos State University', shortName: 'LASU' },
  { id: 'cmp_covenant', name: 'Covenant University', shortName: 'CU' },
  { id: 'cmp_futa', name: 'Federal University of Technology, Akure', shortName: 'FUTA' },
  { id: 'cmp_unilorin', name: 'University of Ilorin', shortName: 'UNILORIN' },
];

/** Two more mock logins (OTP 123456): campus ambassadors. App and mock server only. */
export const meTolu: Me = {
  id: 'usr_tolu',
  username: 'toluonline',
  displayName: 'Tolu Adeyemi',
  avatarUrl: null,
  bio: null,
  phone: '+2348022220000',
  email: null,
  emailVerified: false,
  interests: ['education'],
  roles: ['buyer', 'seller'],
  store: null,
  createdAt: '2026-08-01T09:00:00Z',
};

export const meHalima: Me = {
  id: 'usr_halima',
  username: 'halimab',
  displayName: 'Halima Bello',
  avatarUrl: null,
  bio: null,
  phone: '+2348088880000',
  email: null,
  emailVerified: false,
  interests: ['fashion'],
  roles: ['buyer'],
  store: null,
  createdAt: '2026-09-15T09:00:00Z',
};

export const R8_SEED_USERS: Me[] = [meTolu, meHalima];

const DAY = 86_400_000;
const ADMIN: AdminActor = { id: 'adm_fixture_finance', name: 'Ifeoma (finance)', role: 'finance' };

const FIRST = [
  'Funke',
  'Ibrahim',
  'Chioma',
  'Seyi',
  'Grace',
  'Emeka',
  'Kemi',
  'Uche',
  'Bola',
  'Dayo',
  'Ngozi',
  'Sani',
  'Ada',
  'Tobi',
  'Femi',
  'Zainab',
  'Kelechi',
  'Yemi',
  'Hauwa',
  'Obinna',
];
const LAST = [
  'Alabi',
  'Musa',
  'Eze',
  'Bankole',
  'Okon',
  'Obi',
  'Adeleke',
  'Nnaji',
  'Ade',
  'Ojo',
  'Bello',
  'Lawal',
  'Okafor',
  'Ibe',
  'Yusuf',
];

/** Seed it all. Called once by the referral server while it loads. */
export async function seedReferralFixtures(s: MockReferralServer, o: MockReferralServerOptions) {
  const now = o.earnings.now();
  const m0 = monthKey(now);
  const m1 = shiftMonth(m0, 1);
  const m2 = shiftMonth(m0, 2);
  const ago = (days: number) => now - days * DAY;
  // Inside a month, never in the future.
  const inMonth = (m: string, dayOfMonth: number) =>
    Math.min(now - DAY, monthStart(m) + (dayOfMonth - 1) * DAY + 10 * 3_600_000);
  let n = 0;
  const person = (first: string, last: string, store: string | null, joinedAt: number) => {
    n += 1;
    const id = `rfp_${n}`;
    s.seedPerson({
      id,
      displayName: `${first} ${last}`,
      username: `${first}${last}`.toLowerCase(),
      storeName: store,
      storeSlug: null,
      isSeller: !!store,
      phoneMasked: `+234 80${n % 10} *** ${String(1000 + n).slice(-4)}`,
      joinedAt,
    });
    return id;
  };
  const approved = {
    review: 'approved' as const,
    decidedBy: ADMIN,
    reason: 'Checked: a real, separate seller.',
  };
  const refer = (
    referrerId: string,
    referredId: string,
    createdAt: number,
    extra: Partial<ReferralRecord> = {},
  ) =>
    s.seedReferral({
      referrerId,
      referredId,
      code: referrerId === 'usr_adaeze' ? 'ADAEZE' : 'TOLUONLINE',
      source: 'link',
      createdAt,
      deviceId: null,
      signals: ['first_hundred'],
      blocked: false,
      verifiedAt: null,
      decidedAt: createdAt + DAY,
      decidedBy: approved.decidedBy,
      reason: approved.reason,
      review: approved.review,
      ...extra,
    });

  // ── Adaeze: a busy referrer ───────────────────────────────────────────────
  const A = 'usr_adaeze';
  s.seedDevice(A, 'dev_adaeze_phone');

  const funke = refer(A, person('Funke', 'Alabi', 'Funke Fabrics', ago(55)), ago(55), {
    verifiedAt: ago(52),
  });
  const f1 = await s.seedCommission(funke, {
    priceKobo: 1_200_000,
    productTitle: 'Aso-oke Pattern Pack',
    at: ago(48),
    completedAt: ago(45),
  });
  const f2 = await s.seedCommission(funke, {
    priceKobo: 850_000,
    productTitle: 'Adire Dye Guide',
    at: ago(40),
    completedAt: ago(37),
  });
  await s.seedCommission(funke, {
    priceKobo: 1_500_000,
    productTitle: 'Tailoring Basics Course',
    at: ago(9),
    completedAt: ago(6),
  });
  await s.seedCommission(funke, {
    priceKobo: 600_000,
    productTitle: 'Fabric Shopping List',
    at: ago(1),
    completedAt: now + 2 * DAY,
  });

  const ibrahim = refer(A, person('Ibrahim', 'Musa', 'Musa Beats', ago(30)), ago(30), {
    verifiedAt: ago(29),
  });
  await s.seedCommission(ibrahim, {
    priceKobo: 2_000_000,
    productTitle: 'Afrobeats Drum Kit',
    at: ago(12),
    completedAt: ago(9),
  });
  const refunded = await s.seedCommission(ibrahim, {
    priceKobo: 500_000,
    productTitle: 'Amapiano Loops',
    at: ago(2),
    completedAt: now + DAY,
  });
  if (refunded) await s.seedRefund(refunded.id); // refunded before payout: reversed

  const chioma = refer(A, person('Chioma', 'Eze', 'Chioma Reads', ago(45)), ago(45), {
    verifiedAt: ago(44),
  });
  const c1 = await s.seedCommission(chioma, {
    priceKobo: 3_000_000,
    productTitle: 'JAMB Past Questions',
    at: ago(38),
    completedAt: ago(35),
  });

  // A past payout of referral earnings (paid 4 weeks ago).
  const paidIds = [f1, f2, c1].filter((c) => !!c).map((c) => c!.entryId);
  await o.earnings.addPaidFixturePayout(A, paidIds, ago(28));
  // Chioma's sale was refunded after that payout: recovered from later referral earnings.
  if (c1) await s.seedRefund(c1.id);
  await s.seedCommission(chioma, {
    priceKobo: 2_400_000,
    productTitle: 'WAEC Maths Notes',
    at: ago(5),
    completedAt: ago(2),
  });

  refer(A, person('Seyi', 'Bankole', 'Seyi Studio', inMonth(m0, 3)), inMonth(m0, 3));
  refer(A, person('Grace', 'Okon', 'Grace Bakes', inMonth(m0, 2)), inMonth(m0, 2), {
    verifiedAt: inMonth(m0, 4),
  });
  refer(A, person('Dayo', 'Ojo', 'Dayo Prints', inMonth(m0, 1)), inMonth(m0, 1), {
    verifiedAt: inMonth(m0, 2),
  });
  refer(A, person('Ada', 'Okafor', 'Ada Crafts', inMonth(m1, 6)), inMonth(m1, 6), {
    verifiedAt: inMonth(m1, 8),
  });
  refer(A, person('Sani', 'Lawal', 'Sani Tech', inMonth(m1, 12)), inMonth(m1, 12), {
    verifiedAt: inMonth(m1, 13),
  });
  refer(A, person('Hauwa', 'Yusuf', 'Hauwa Henna', inMonth(m1, 20)), inMonth(m1, 20), {
    verifiedAt: inMonth(m1, 22),
  });

  // Under review (one of the first 100): its commission is held.
  const emeka = refer(A, person('Emeka', 'Obi', 'Emeka Gadgets', ago(4)), ago(4), {
    review: 'pending',
    decidedBy: null,
    decidedAt: null,
    reason: null,
    verifiedAt: ago(3),
  });
  await s.seedCommission(emeka, {
    priceKobo: 1_000_000,
    productTitle: 'Phone Repair Guide',
    at: ago(2),
    completedAt: now + DAY,
  });

  // Under review: a burst of sign-ups and two accounts on one phone.
  refer(A, person('Bola', 'Ade', null, ago(1)), ago(1), {
    review: 'pending',
    decidedBy: null,
    decidedAt: null,
    reason: null,
    signals: ['first_hundred', 'burst', 'device_cluster'],
    deviceId: 'dev_shared_7',
    source: 'web_ref',
  });

  // Fraud: the referrer's second phone number on the referrer's own phone (blocked).
  const kemi = refer(A, person('Kemi', 'Adeleke', 'Kemi Shop', ago(20)), ago(20), {
    review: 'none',
    decidedBy: null,
    decidedAt: null,
    reason: null,
    deviceId: 'dev_adaeze_phone',
    source: 'code_field',
  });
  await s.seedBlock(kemi, 'shared_device');

  // Fraud: a referred seller who added the referrer's bank account (blocked, commission voided).
  const uche = refer(A, person('Uche', 'Nnaji', 'Uche Electronics', ago(25)), ago(25), {
    verifiedAt: ago(24),
  });
  await s.seedCommission(uche, {
    priceKobo: 700_000,
    productTitle: 'Solar Setup Guide',
    at: ago(3),
    completedAt: now + DAY,
  });
  await s.seedBlock(uche, 'shared_bank');

  // ── Leaderboard: other referrers (fixture people), last month and this month ─
  const boardPeople = [
    ['Kola', 'Adeyemi', 'Kola Creates', 9, 4],
    ['Tobi', 'Ogunleye', 'Beats by Tobi', 7, 3],
    ['Femi', 'Ibe', 'Femi Fits', 6, 5],
    ['Zainab', 'Bello', 'Zee Scents', 5, 2],
    ['Kelechi', 'Okafor', 'Kelechi Kicks', 5, 1],
    ['Yemi', 'Ade', 'Yemi Yarns', 4, 2],
    ['Obinna', 'Eze', 'Obi Prints', 3, 1],
    ['Ngozi', 'Lawal', 'Ngo Naturals', 2, 2],
    ['Sade', 'Ojo', 'Sade Snacks', 2, 1],
    ['Bayo', 'Musa', 'Bayo Barbers', 2, 0],
    ['Lola', 'Ibe', 'Lola Lashes', 1, 1],
  ] as const;
  for (const [first, last, store, last1, this0] of boardPeople) {
    const id = person(first, last, store, ago(120));
    s.seedBoard([
      { personId: id, month: m1, count: last1 },
      { personId: id, month: m0, count: this0 },
    ]);
    // One of them chose not to appear on the leaderboard.
    if (first === 'Femi') s.seedOptOut(id);
  }

  // ── Ambassadors on two campuses ───────────────────────────────────────────
  for (const u of R8_SEED_USERS) await o.compliance.seedAcceptances(u);
  await o.earnings.addTestAccount('usr_tolu', 'Tolu Adeyemi');
  await o.compliance.seedTier1('usr_tolu', true);
  s.seedAmbassador({
    userId: 'usr_tolu',
    campusId: 'cmp_unilag',
    since: monthStart(m2) + 2 * DAY,
    active: true,
    version: 1,
  });
  s.seedAmbassador({
    userId: 'usr_halima',
    campusId: 'cmp_abu',
    since: monthStart(m1) + 3 * DAY,
    active: true,
    version: 1,
  });

  let k = 0;
  const signups = (ambassador: string, m: string, verified: number, unverified: number) => {
    for (let i = 0; i < verified + unverified; i++) {
      const first = FIRST[k % FIRST.length]!;
      const last = LAST[(k * 7) % LAST.length]!;
      k += 1;
      const joined = inMonth(m, 1 + (i % 25));
      const isSeller = i % 3 === 0;
      const id = person(first, last, isSeller ? `${first}’s Shop` : null, joined);
      const r = s.seedReferral({
        referrerId: ambassador,
        referredId: id,
        code: ambassador === 'usr_tolu' ? 'TOLUONLINE' : 'HALIMAB',
        source: 'link',
        createdAt: joined,
        deviceId: null,
        signals: [],
        review: 'none',
        blocked: false,
        verifiedAt: i < verified ? Math.min(now - DAY, joined + DAY) : null,
      });
      // Within the first 100 programme-wide: reviewed and approved like every early referral.
      if (r.position !== null) {
        r.review = 'approved';
        r.signals.push('first_hundred');
        r.decidedBy = ADMIN;
        r.decidedAt = joined + DAY;
      }
    }
  };
  // Tolu: two months ago paid; last month big (two approvals needed); this month 7 of 10.
  signups('usr_tolu', m2, 12, 2);
  signups('usr_tolu', m1, 172, 9);
  signups('usr_tolu', m0, 7, 3);
  // Halima: last month 11 verified (her pay waits for verified identity, 18+).
  signups('usr_halima', m1, 11, 4);
  signups('usr_halima', m0, 3, 2);
  await s.seedApprovedMonth(m2, ADMIN, monthStart(m1) + 6 * DAY);
}
