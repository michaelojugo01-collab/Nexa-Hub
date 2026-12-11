/**
 * R1 fixtures (tips, pay what you want, bundles). Dated relative to "now" so the month views and
 * Top Supporters always have data. Pay-what-you-want products are in `products.ts` (prd_040–042).
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Tip settings per store. Stores not listed here start with tips off. */
export const tipSettingsFixtures: Record<
  string,
  { enabled: boolean; thankYouNote: string | null }
> = {
  // Adaeze (busy seller): tips on, with a note.
  adaezeprints: {
    enabled: true,
    thankYouNote: 'Thank you! Every tip keeps new patterns coming. — Adaeze',
  },
  // Amaka (no sales yet): tips on, no note.
  amakaskincare: { enabled: true, thankYouNote: null },
  // Tunde: tips off (no tip button on his store).
  studysmartabuja: { enabled: false, thankYouNote: null },
  kolacreates: { enabled: true, thankYouNote: null },
};

/** People who tip in the fixtures but never sign in (first names only reach the app). */
export const fixtureSupporters: Record<string, string> = {
  usr_fx_tolu: 'Tolu',
  usr_fx_bisi: 'Bisi',
  usr_fx_emeka: 'Emeka',
  usr_fx_halima: 'Halima',
  usr_fx_segun: 'Segun',
  usr_fx_ife: 'Ife',
};

export type TipFixture = {
  orderId: string;
  storeSlug: string;
  userId: string;
  amountKobo: number;
  message: string | null;
  visibility: 'public' | 'private';
  agoMs: number;
  /** A report the seller already filed on the message (admin moderation queue). */
  reported?: { reason: 'other'; detail: string };
};

const tip = (
  n: number,
  userId: string,
  amountKobo: number,
  agoMs: number,
  extra: Partial<TipFixture> = {},
): TipFixture => ({
  orderId: `ord_fx_tip_${String(n).padStart(2, '0')}`,
  storeSlug: 'adaezeprints',
  userId,
  amountKobo,
  message: null,
  visibility: 'public',
  agoMs,
  ...extra,
});

/**
 * About a month of tips for Adaeze Prints (this month and last), two private, one with a
 * message she reported. Chidi (a mock login) tips publicly, Ngozi privately.
 */
export const tipFixtures: TipFixture[] = [
  tip(1, 'usr_fx_tolu', 500_000, 2 * HOUR, { message: 'Your ankara pack saved my shop launch!' }),
  tip(2, 'usr_chidi', 100_000, 1 * DAY, { message: 'Love the adire mockups.' }),
  tip(3, 'usr_fx_bisi', 200_000, 2 * DAY),
  tip(4, 'usr_ngozi', 1_000_000, 3 * DAY, {
    visibility: 'private',
    message: 'Thank you for the help with my order.',
  }),
  tip(5, 'usr_fx_tolu', 100_000, 4 * DAY),
  tip(6, 'usr_fx_emeka', 50_000, 6 * DAY, {
    message: 'Pay me on WhatsApp for more designs 0803 000 0000',
    reported: { reason: 'other', detail: 'Asks people to pay outside Nexa Hub.' },
  }),
  tip(7, 'usr_fx_halima', 200_000, 8 * DAY),
  tip(8, 'usr_fx_segun', 50_000, 10 * DAY, { visibility: 'private' }),
  tip(9, 'usr_fx_ife', 100_000, 12 * DAY, { message: 'More gele tutorials please!' }),
  tip(10, 'usr_chidi', 50_000, 15 * DAY),
  tip(11, 'usr_fx_bisi', 500_000, 20 * DAY),
  tip(12, 'usr_fx_halima', 100_000, 26 * DAY),
  tip(13, 'usr_fx_tolu', 200_000, 33 * DAY),
  tip(14, 'usr_fx_emeka', 100_000, 40 * DAY),
];

export type BundleFixture = {
  id: string;
  storeSlug: string;
  title: string;
  description: string;
  productIds: string[];
  priceKobo: number | null;
  state: 'draft' | 'live' | 'unpublished';
  agoMs: number;
};

/**
 * Bundles of 2 to 6 items. Chidi owns prd_001, prd_007, prd_013, prd_019, prd_025 and prd_033
 * (prd_030 was refunded), so: "Pattern starter pack" = he owns all; "Fashion business kit" =
 * he owns 2 of 3; Kola's "Brand in a box" = he owns none.
 */
export const bundleFixtures: BundleFixture[] = [
  {
    id: 'bdl_001',
    storeSlug: 'adaezeprints',
    title: 'Fashion business kit',
    description: 'The pattern pack, the gele tutorial and the Notion business OS in one.',
    productIds: ['prd_001', 'prd_019', 'prd_030'],
    priceKobo: 1_200_000,
    state: 'live',
    agoMs: 6 * DAY,
  },
  {
    id: 'bdl_002',
    storeSlug: 'adaezeprints',
    title: 'Pattern starter pack',
    description: 'Ankara patterns and adire mockups for your first collection.',
    productIds: ['prd_001', 'prd_007'],
    priceKobo: 600_000,
    state: 'live',
    agoMs: 9 * DAY,
  },
  {
    id: 'bdl_003',
    storeSlug: 'adaezeprints',
    title: 'Everything Adaeze',
    description: 'All six of my products at one price.',
    productIds: ['prd_001', 'prd_007', 'prd_013', 'prd_019', 'prd_025', 'prd_030'],
    priceKobo: 1_800_000,
    state: 'draft',
    agoMs: 1 * DAY,
  },
  {
    id: 'bdl_004',
    storeSlug: 'kolacreates',
    title: 'Brand in a box',
    description: 'Logos, flyers, Instagram kit, business cards and a bookkeeping tracker.',
    productIds: ['prd_003', 'prd_009', 'prd_015', 'prd_021', 'prd_026'],
    priceKobo: 2_000_000,
    state: 'live',
    agoMs: 4 * DAY,
  },
];
