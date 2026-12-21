import type { DeliveryOption, LinkTag, ReturnReason } from '@nexa/api-contract';

import type { ClickRecord, TrackingLinkRecord } from '../attribution/server';
import { platformFeeKobo } from '../orders/fees';
import { withLabel, type MovementRecord } from '../products/physical';

/**
 * R6 demo vendor (docs/decisions.md 2026-12-21 R6): **Kemi Threads** (Kemi, 0809 888 0000),
 * a busy seller of physical fashion items. About 12 months of orders are generated here from a
 * fixed seed, once per Lagos day, and every mock takes its own slice of the SAME orders:
 *
 * - R4: stock rows and movements (listing, restocks, one movement per sold line);
 * - R5: the physical order records (lines, delivery, times, shipment, returns);
 * - F6: the order records (status, total, fee, stored attribution);
 * - F7: the sale and refund entries (and weekly payouts);
 * - attribution: link clicks and three tracking links.
 *
 * Nothing after the start of today (Lagos) is applied, so recent orders are still open
 * (to accept, packing, on the way, delivered, a return waiting) and the mocks' own timers
 * carry on from there. Salary-week, weekend and festive spikes; stock-outs; expired holds;
 * returns with reasons; late and failed deliveries; buyers across states; repeat buyers.
 */

export const KEMI_USER_ID = 'usr_kemi';
export const KEMI_PHONE = '+2348098880000';
export const KEMI_STORE = 'kemithreads';
export const KEMI_STORE_NAME = 'Kemi Threads';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MIN = 60_000;
const WAT = HOUR;
const HISTORY_DAYS = 365;

export const KEMI_DELIVERY: DeliveryOption[] = (
  [
    {
      kind: 'pickup',
      areas: ['lagos'],
      fee: null,
      etaDays: null,
      note: 'Surulere, Mon–Sat 10am–6pm.',
    },
    {
      kind: 'local_delivery',
      areas: ['lagos'],
      fee: { amountKobo: 200_000, currency: 'NGN' },
      etaDays: { min: 1, max: 2 },
      note: null,
    },
    {
      kind: 'nationwide',
      areas: [],
      fee: { amountKobo: 450_000, currency: 'NGN' },
      etaDays: { min: 3, max: 5 },
      note: null,
    },
  ] as Omit<DeliveryOption, 'label'>[]
).map(withLabel);

export type KemiVariant = {
  id: string;
  options: Record<string, string>;
  priceKobo: number | null;
  weight: number;
};

export type KemiProduct = {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceKobo: number;
  category: string;
  tags: string[];
  weight: number;
  options: { name: string; values: string[] }[];
  variants: KemiVariant[];
  /** Units added at listing and at each restock. */
  restockTo: number;
  threshold: number;
  photo: string;
};

const v = (
  pid: string,
  key: string,
  options: Record<string, string>,
  weight: number,
  priceKobo: number | null = null,
): KemiVariant => ({ id: `var_${pid}_${key}`, options, priceKobo, weight });

export const KEMI_PRODUCTS: KemiProduct[] = [
  {
    id: 'prd_k01',
    slug: 'ankara-wrap-dress',
    title: 'Ankara wrap dress',
    description: 'Midi wrap dress in bright Ankara, tie waist, side pockets. True to size.',
    priceKobo: 2_400_000,
    category: 'fashion',
    tags: ['ankara', 'dress'],
    weight: 32,
    options: [
      { name: 'Size', values: ['S', 'M', 'L', 'XL'] },
      { name: 'Colour', values: ['Blue', 'Red'] },
    ],
    variants: [
      v('k01', 's_blue', { Size: 'S', Colour: 'Blue' }, 6),
      v('k01', 's_red', { Size: 'S', Colour: 'Red' }, 4),
      v('k01', 'm_blue', { Size: 'M', Colour: 'Blue' }, 14),
      v('k01', 'm_red', { Size: 'M', Colour: 'Red' }, 9),
      v('k01', 'l_blue', { Size: 'L', Colour: 'Blue' }, 12),
      v('k01', 'l_red', { Size: 'L', Colour: 'Red' }, 7),
      v('k01', 'xl_blue', { Size: 'XL', Colour: 'Blue' }, 5, 2_550_000),
      v('k01', 'xl_red', { Size: 'XL', Colour: 'Red' }, 3, 2_550_000),
    ],
    restockTo: 12,
    threshold: 3,
    photo: 'kemi-dress',
  },
  {
    id: 'prd_k02',
    slug: 'leather-slides',
    title: 'Handmade leather slides',
    description: 'Leather slides made in Aba. Order your usual size.',
    priceKobo: 1_500_000,
    category: 'fashion',
    tags: ['shoes', 'leather'],
    weight: 20,
    options: [{ name: 'Size', values: ['39', '40', '41', '42', '43', '44'] }],
    variants: [
      v('k02', '39', { Size: '39' }, 3),
      v('k02', '40', { Size: '40' }, 6),
      v('k02', '41', { Size: '41' }, 8),
      v('k02', '42', { Size: '42' }, 9),
      v('k02', '43', { Size: '43' }, 6),
      v('k02', '44', { Size: '44' }, 3),
    ],
    restockTo: 10,
    threshold: 2,
    photo: 'kemi-slides',
  },
  {
    id: 'prd_k03',
    slug: 'adire-kaftan',
    title: 'Adire kaftan for men',
    description: 'Hand-dyed adire kaftan, relaxed fit, with a matching cap.',
    priceKobo: 2_800_000,
    category: 'fashion',
    tags: ['adire', 'kaftan'],
    weight: 14,
    options: [{ name: 'Size', values: ['M', 'L', 'XL'] }],
    variants: [
      v('k03', 'm', { Size: 'M' }, 4),
      v('k03', 'l', { Size: 'L' }, 6),
      v('k03', 'xl', { Size: 'XL' }, 3),
    ],
    restockTo: 8,
    threshold: 2,
    photo: 'kemi-kaftan',
  },
  {
    id: 'prd_k04',
    slug: 'beaded-clutch-bag',
    title: 'Beaded clutch bag',
    description: 'Hand-beaded evening clutch with a gold chain. Fits a phone and keys.',
    priceKobo: 1_250_000,
    category: 'fashion',
    tags: ['bag', 'beads'],
    weight: 14,
    options: [],
    variants: [],
    restockTo: 14,
    threshold: 3,
    photo: 'kemi-clutch',
  },
  {
    id: 'prd_k05',
    slug: 'aso-oke-fila-cap',
    title: 'Aso-oke fila cap',
    description: 'Woven aso-oke cap, one size with an inner band.',
    priceKobo: 650_000,
    category: 'fashion',
    tags: ['aso-oke', 'cap'],
    weight: 12,
    options: [{ name: 'Colour', values: ['Gold', 'Wine', 'Navy'] }],
    variants: [
      v('k05', 'gold', { Colour: 'Gold' }, 5),
      v('k05', 'wine', { Colour: 'Wine' }, 3),
      v('k05', 'navy', { Colour: 'Navy' }, 3),
    ],
    restockTo: 12,
    threshold: 3,
    photo: 'kemi-fila',
  },
  {
    id: 'prd_k06',
    slug: 'kids-ankara-set',
    title: 'Kids’ Ankara two-piece',
    description: 'Top and shorts in soft Ankara cotton for children.',
    priceKobo: 1_100_000,
    category: 'fashion',
    tags: ['kids', 'ankara'],
    weight: 8,
    options: [{ name: 'Age', values: ['2–3', '4–5', '6–7'] }],
    variants: [
      v('k06', '2_3', { Age: '2–3' }, 3),
      v('k06', '4_5', { Age: '4–5' }, 4),
      v('k06', '6_7', { Age: '6–7' }, 3),
    ],
    restockTo: 6,
    threshold: 2,
    photo: 'kemi-kids',
  },
];

export const variantLabelOf = (p: KemiProduct, variantId: string | null) =>
  variantId ? Object.values(p.variants.find((x) => x.id === variantId)!.options).join(' · ') : null;

// ── Buyers and places ────────────────────────────────────────────────────────

const FIRST = [
  'Tolu',
  'Ngozi',
  'Bola',
  'Chioma',
  'Ifeanyi',
  'Hauwa',
  'Emeka',
  'Yemi',
  'Adaobi',
  'Musa',
  'Funmi',
  'Uche',
  'Zainab',
  'Kelechi',
  'Bisi',
  'Obinna',
  'Aisha',
  'Segun',
  'Nkechi',
  'Dayo',
  'Temi',
  'Ijeoma',
  'Kunle',
  'Halima',
  'Chidinma',
  'Femi',
  'Amarachi',
  'Sade',
  'Ebuka',
  'Ruth',
];
const LAST = [
  'Okafor',
  'Adeyemi',
  'Bello',
  'Eze',
  'Balogun',
  'Ibrahim',
  'Nwosu',
  'Ogunleye',
  'Okeke',
  'Abubakar',
  'Adewale',
  'Obi',
  'Lawal',
  'Uzor',
  'Afolabi',
];

const PLACES: { state: string; stateName: string; weight: number; lgas: string[] }[] = [
  {
    state: 'lagos',
    stateName: 'Lagos',
    weight: 50,
    lgas: [
      'Surulere',
      'Ikeja',
      'Eti-Osa',
      'Alimosho',
      'Lagos Mainland',
      'Kosofe',
      'Ikorodu',
      'Oshodi-Isolo',
      'Shomolu',
    ],
  },
  {
    state: 'fct',
    stateName: 'FCT (Abuja)',
    weight: 12,
    lgas: ['Abuja Municipal', 'Bwari', 'Gwagwalada'],
  },
  { state: 'rivers', stateName: 'Rivers', weight: 8, lgas: ['Port Harcourt', 'Obio-Akpor'] },
  {
    state: 'oyo',
    stateName: 'Oyo',
    weight: 6,
    lgas: ['Ibadan North', 'Ibadan South-West', 'Oluyole'],
  },
  {
    state: 'ogun',
    stateName: 'Ogun',
    weight: 6,
    lgas: ['Abeokuta South', 'Ado-Odo/Ota', 'Ijebu Ode'],
  },
  { state: 'enugu', stateName: 'Enugu', weight: 4, lgas: ['Enugu North', 'Enugu East'] },
  { state: 'delta', stateName: 'Delta', weight: 3, lgas: ['Warri South', 'Oshimili South'] },
  { state: 'edo', stateName: 'Edo', weight: 3, lgas: ['Oredo', 'Egor'] },
  { state: 'anambra', stateName: 'Anambra', weight: 3, lgas: ['Onitsha North', 'Awka South'] },
  { state: 'kano', stateName: 'Kano', weight: 2, lgas: ['Nassarawa', 'Tarauni'] },
  { state: 'kaduna', stateName: 'Kaduna', weight: 2, lgas: ['Kaduna North'] },
  { state: 'akwa-ibom', stateName: 'Akwa Ibom', weight: 1, lgas: ['Uyo'] },
];

export type KemiBuyer = {
  id: string;
  firstName: string;
  fullName: string;
  state: string;
  stateName: string;
  lga: string;
  street: string;
};

// ── Orders ──────────────────────────────────────────────────────────────────

export type KemiState =
  | 'pending'
  | 'paid'
  | 'accepted'
  | 'dispatched'
  | 'delivered'
  | 'confirmed'
  | 'returned'
  | 'refunded';

export type KemiLine = {
  productId: string;
  variantId: string | null;
  quantity: number;
  unitKobo: number;
};

export type KemiReturn = {
  createdAt: number;
  reason: ReturnReason;
  note: string;
  status: 'requested' | 'approved' | 'declined' | 'received' | 'refunded';
  respondBy: number;
  approvedAt: number | null;
  declinedAt: number | null;
  receivedAt: number | null;
  refundedAt: number | null;
};

export type KemiOrder = {
  id: string;
  number: string;
  buyer: KemiBuyer;
  lines: KemiLine[];
  subtotalKobo: number;
  deliveryFeeKobo: number | null;
  totalKobo: number;
  /** The one fee rule on the items, plus a courier's fee (collected by Nexa, R5 Part B). */
  feeKobo: number;
  method: 'pickup' | 'seller_delivery' | 'courier';
  deliveryLabel: string;
  etaLabel: string | null;
  etaDaysMax: number | null;
  courierService: 'standard' | 'express' | null;
  paymentMethod: 'card' | 'bank_transfer' | 'ussd';
  createdAt: number;
  holdExpiresAt: number;
  paidAt: number | null;
  acceptBy: number | null;
  acceptedAt: number | null;
  packedAt: number | null;
  dispatchedAt: number | null;
  failedAttemptAt: number | null;
  deliveredAt: number | null;
  autoConfirmAt: number | null;
  confirmedAt: number | null;
  confirmedBy: 'buyer' | 'auto' | null;
  declinedAt: number | null;
  refundedAt: number | null;
  refundedBecause: 'declined' | 'returned' | null;
  ret: KemiReturn | null;
  state: KemiState;
  release: 'not_paid' | 'held' | 'released' | 'refunded';
  /** The attribution decided at checkout (the same rule as the attribution mock). */
  attribution: {
    source: string;
    kind: 'tagged' | 'direct' | 'untracked';
    trackingLinkId: string | null;
  };
};

export type KemiHistory = {
  anchor: number;
  orders: KemiOrder[];
  /** Stock row (product id or variant id) → current stock. */
  stock: Map<string, number>;
  /** Product id → movements, newest first. */
  movements: Map<string, MovementRecord[]>;
  clicks: ClickRecord[];
  links: TrackingLinkRecord[];
  buyers: KemiBuyer[];
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: T[], weight: (t: T) => number): T {
  const total = items.reduce((a, t) => a + weight(t), 0);
  let x = rand() * total;
  for (const t of items) {
    x -= weight(t);
    if (x < 0) return t;
  }
  return items.at(-1)!;
}

/** Lagos calendar parts of a time. */
const lagos = (ms: number) => {
  const d = new Date(ms + WAT);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay() };
};
const lagosMidnight = (ms: number) => Math.floor((ms + WAT) / DAY) * DAY - WAT;

/** Orders a day is expected to bring (salary week, weekends, festive seasons, quiet January). */
function demand(dayStart: number) {
  const { m, d, wd } = lagos(dayStart);
  let x = 2.1;
  if (d >= 25 || d <= 3) x *= 1.7; // salary week
  if (wd === 5 || wd === 6) x *= 1.25; // Fri, Sat
  if (wd === 0) x *= 0.85;
  if (m === 12 && d >= 8 && d <= 24) x *= 2.3; // Christmas shopping
  if (m === 12 && d >= 25) x *= 0.7;
  if (m === 1 && d <= 20) x *= 0.6; // quiet January
  if (m === 3 && d >= 14 && d <= 21) x *= 1.5; // Eid al-Fitr (approx.)
  if (m === 4 && d <= 6) x *= 1.3; // Easter (approx.)
  if (m === 5 && d >= 22 && d <= 28) x *= 1.5; // Eid al-Adha (approx.)
  if (m === 10 && d === 1) x *= 1.4; // Independence Day
  return x;
}

/** Hour weights (Lagos): lunch and evening peaks. */
const HOURS = [1, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 9, 8, 6, 6, 7, 8, 10, 13, 14, 12, 8, 4];

type SourcePlan = {
  source: string;
  kind: 'tagged' | 'direct';
  weight: number;
  tag?: LinkTag['source'];
};
const SOURCES: SourcePlan[] = [
  { source: 'whatsapp', kind: 'tagged', weight: 30, tag: 'whatsapp' },
  { source: 'instagram', kind: 'tagged', weight: 15, tag: 'instagram' },
  { source: 'tiktok', kind: 'tagged', weight: 9, tag: 'tiktok' },
  { source: 'link', kind: 'tagged', weight: 10, tag: 'link' },
  { source: 'qr', kind: 'tagged', weight: 4, tag: 'qr' },
  { source: 'copy_link', kind: 'tagged', weight: 4, tag: 'copy_link' },
  { source: 'x', kind: 'tagged', weight: 2, tag: 'x' },
  { source: 'direct_search', kind: 'direct', weight: 9 },
  { source: 'direct_home', kind: 'direct', weight: 5 },
  { source: 'direct_discover', kind: 'direct', weight: 4 },
  { source: 'direct_store_page', kind: 'direct', weight: 6 },
  { source: 'direct_product_page', kind: 'direct', weight: 2 },
];
/** Orders older than this show "Not tracked" (from before tags; the demo's past). */
const UNTRACKED_BEFORE_DAYS = 300;

const RETURN_NOTES: Record<ReturnReason, string> = {
  not_as_described: 'The colour is different from the photos.',
  damaged: 'A seam was torn when it arrived.',
  wrong_item: 'I got a different size from the one I ordered.',
};

const cache = new Map<number, KemiHistory>();

/** The history for the Lagos day that contains `now` (same result all day, for every mock). */
export function kemiHistory(now = Date.now()): KemiHistory {
  const anchor = lagosMidnight(now);
  const hit = cache.get(anchor);
  if (hit) return hit;
  const h = generate(anchor);
  cache.clear();
  cache.set(anchor, h);
  return h;
}

function generate(anchor: number): KemiHistory {
  const rand = mulberry32(2026_06);
  const start = anchor - HISTORY_DAYS * DAY;
  const at = (ms: number) => ms < anchor; // only what already happened is applied

  // Tracking links (created at fixed days before today).
  const links: TrackingLinkRecord[] = [
    {
      id: 'tl_k_bio',
      storeSlug: KEMI_STORE,
      name: 'Instagram bio',
      code: 'KMBIO7',
      productId: null,
      createdAt: anchor - 220 * DAY,
      archivedAt: null,
    },
    {
      id: 'tl_k_status',
      storeSlug: KEMI_STORE,
      name: 'WhatsApp status',
      code: 'KMWA42',
      productId: 'prd_k01',
      createdAt: anchor - 95 * DAY,
      archivedAt: null,
    },
    {
      id: 'tl_k_flyer',
      storeSlug: KEMI_STORE,
      name: 'Dec sale flyer',
      code: 'KMDEC9',
      productId: null,
      createdAt: anchor - 26 * DAY,
      archivedAt: null,
    },
    {
      id: 'tl_k_popup',
      storeSlug: KEMI_STORE,
      name: 'Yaba pop-up stand',
      code: 'KMPOP3',
      productId: null,
      createdAt: anchor - 170 * DAY,
      archivedAt: anchor - 120 * DAY,
    },
  ];

  // Stock rows.
  const stock = new Map<string, number>();
  const movements = new Map<string, MovementRecord[]>();
  const restockDue = new Map<string, number>();
  let mseq = 0;
  const rowsOf = (p: KemiProduct) => (p.variants.length ? p.variants.map((x) => x.id) : [p.id]);
  const move = (
    p: KemiProduct,
    itemId: string,
    delta: number,
    reason: MovementRecord['reason'],
    when: number,
    note: string | null,
    by: string,
  ) => {
    const next = (stock.get(itemId) ?? 0) + delta;
    stock.set(itemId, next);
    const list = movements.get(p.id) ?? [];
    list.push({
      id: `mov_k_${(mseq++).toString(36)}`,
      itemId,
      delta,
      stockAfter: next,
      reason,
      note,
      by,
      createdAt: new Date(when).toISOString(),
    });
    movements.set(p.id, list);
  };
  for (const p of KEMI_PRODUCTS) {
    for (const row of rowsOf(p)) {
      move(p, row, p.restockTo, 'listing_created', start - DAY, null, 'You');
    }
  }

  const buyers: KemiBuyer[] = [];
  const newBuyer = (): KemiBuyer => {
    const place = pick(rand, PLACES, (x) => x.weight);
    const first = FIRST[Math.floor(rand() * FIRST.length)]!;
    const last = LAST[Math.floor(rand() * LAST.length)]!;
    const b = {
      id: `byk_${(buyers.length + 1).toString(36).padStart(3, '0')}`,
      firstName: first,
      fullName: `${first} ${last}`,
      state: place.state,
      stateName: place.stateName,
      lga: place.lgas[Math.floor(rand() * place.lgas.length)]!,
      street: `${1 + Math.floor(rand() * 60)} ${['Adeniran', 'Bode Thomas', 'Allen', 'Awolowo', 'Herbert Macaulay', 'Ademola'][Math.floor(rand() * 6)]} Street`,
    };
    buyers.push(b);
    return b;
  };

  const orders: KemiOrder[] = [];
  const clicks: ClickRecord[] = [];
  let cseq = 0;
  let oseq = 0;
  const click = (
    source: LinkTag['source'],
    when: number,
    productSlug: string | null,
    linkId: string | null,
  ) => {
    const link = linkId ? links.find((l) => l.id === linkId)! : null;
    clicks.push({
      id: `clk_k${(cseq++).toString(36)}`,
      at: when,
      storeSlug: KEMI_STORE,
      productSlug,
      tag: {
        source,
        medium: source === 'link' ? 'tracking_link' : source === 'qr' ? 'qr' : 'share',
        campaign: productSlug ? 'product' : 'store',
        linkCode: link?.code ?? null,
      },
      platform: rand() < 0.8 ? 'android' : rand() < 0.6 ? 'ios' : 'web',
      anonymousId: null,
      linkId,
    });
  };

  for (let day = start; day < anchor; day += DAY) {
    // Restocks that arrive today.
    for (const p of KEMI_PRODUCTS) {
      for (const row of rowsOf(p)) {
        const due = restockDue.get(row);
        if (due !== undefined && due <= day + 9 * HOUR) {
          const add = p.restockTo - (stock.get(row) ?? 0);
          if (add > 0)
            move(p, row, add, 'restock', day + 9 * HOUR, 'New batch from the tailor', 'You');
          restockDue.delete(row);
        }
      }
    }
    const daysAgo = Math.round((anchor - day) / DAY);
    const n = Math.floor(demand(day) + rand() * 1.2);
    const activeLinks = links.filter(
      (l) => l.createdAt <= day && (l.archivedAt === null || l.archivedAt > day),
    );
    // Clicks that didn't turn into orders (estimated traffic), per tagged source.
    for (const s of SOURCES) {
      if (s.kind !== 'tagged' || daysAgo > UNTRACKED_BEFORE_DAYS) continue;
      if (s.source === 'link' && activeLinks.length === 0) continue;
      const extra = Math.floor((demand(day) * s.weight * (0.9 + rand() * 0.9)) / 8);
      for (let i = 0; i < extra; i++) {
        const p = rand() < 0.6 ? pick(rand, KEMI_PRODUCTS, (x) => x.weight) : null;
        const linkId =
          s.source === 'link' ? activeLinks[Math.floor(rand() * activeLinks.length)]!.id : null;
        click(
          s.tag!,
          day + Math.floor(rand() * 24) * HOUR + Math.floor(rand() * 60) * MIN,
          p?.slug ?? null,
          linkId,
        );
      }
    }
    for (let k = 0; k < n; k++) {
      const hour = pick(
        rand,
        HOURS.map((w, i) => ({ w, i })),
        (x) => x.w,
      ).i;
      const created = day + hour * HOUR + Math.floor(rand() * 60) * MIN;
      if (!at(created)) continue;
      // Buyer: about 27% of orders come from someone who bought before.
      const repeat = buyers.length > 30 && rand() < 0.27;
      const buyer = repeat ? buyers[Math.floor(rand() * buyers.length)]! : newBuyer();
      // Lines.
      const lineCount = rand() < 0.2 ? 2 : 1;
      const lines: KemiLine[] = [];
      for (let l = 0; l < lineCount; l++) {
        const p = pick(rand, KEMI_PRODUCTS, (x) => x.weight);
        if (lines.some((x) => x.productId === p.id)) continue;
        const variant = p.variants.length ? pick(rand, p.variants, (x) => x.weight) : null;
        const quantity = rand() < 0.86 ? 1 : rand() < 0.85 ? 2 : 3;
        lines.push({
          productId: p.id,
          variantId: variant?.id ?? null,
          quantity,
          unitKobo: variant?.priceKobo ?? p.priceKobo,
        });
      }
      // Sold out: the buyer can't order that item (lost demand; analytics estimates it).
      const available = lines.filter(
        (x) => (stock.get(x.variantId ?? x.productId) ?? 0) >= x.quantity,
      );
      if (available.length === 0) continue;
      // Delivery.
      const lagosBuyer = buyer.state === 'lagos';
      const r = rand();
      const method: KemiOrder['method'] = lagosBuyer
        ? r < 0.22
          ? 'pickup'
          : r < 0.78
            ? 'seller_delivery'
            : 'courier'
        : r < 0.68
          ? 'seller_delivery'
          : 'courier';
      const express = method === 'courier' && lagosBuyer && rand() < 0.3;
      const fee =
        method === 'pickup'
          ? null
          : method === 'seller_delivery'
            ? lagosBuyer
              ? 200_000
              : 450_000
            : express
              ? 450_000
              : lagosBuyer
                ? 300_000
                : 650_000;
      const etaDaysMax =
        method === 'pickup'
          ? null
          : method === 'seller_delivery'
            ? lagosBuyer
              ? 2
              : 5
            : express
              ? 0
              : lagosBuyer
                ? 2
                : 5;
      const subtotal = available.reduce((a, x) => a + x.unitKobo * x.quantity, 0);
      const total = subtotal + (fee ?? 0);
      const feeKobo = platformFeeKobo(subtotal) + (method === 'courier' ? (fee ?? 0) : 0);
      // Source (decided at checkout by the rule; the click comes first).
      const old = daysAgo > UNTRACKED_BEFORE_DAYS;
      let plan = pick(rand, SOURCES, (x) => x.weight);
      if (plan.source === 'link' && activeLinks.length === 0) plan = SOURCES[0]!;
      const linkId =
        plan.source === 'link' ? activeLinks[Math.floor(rand() * activeLinks.length)]!.id : null;
      if (!old && plan.kind === 'tagged') {
        const before = rand() < 0.7 ? rand() * 3 * HOUR : rand() * 6 * DAY;
        click(plan.tag!, Math.max(start, created - before), null, linkId);
      }
      const o: KemiOrder = {
        id: `ord_fx_k${(oseq++).toString(36).padStart(4, '0')}`,
        number: `NXH-K-${3100 + oseq}`,
        buyer,
        lines: available,
        subtotalKobo: subtotal,
        deliveryFeeKobo: fee,
        totalKobo: total,
        feeKobo,
        method,
        deliveryLabel:
          method === 'pickup'
            ? 'Pickup in Lagos'
            : method === 'seller_delivery'
              ? lagosBuyer
                ? 'Seller delivery in Lagos'
                : 'Seller delivery anywhere in Nigeria'
              : express
                ? 'Mock Express · Express'
                : 'Mock Express · Standard',
        etaLabel:
          method === 'pickup'
            ? 'Ready when the seller says'
            : etaDaysMax === 0
              ? 'Same day'
              : etaDaysMax === 2
                ? '1–2 days'
                : '3–5 days',
        etaDaysMax,
        courierService: method === 'courier' ? (express ? 'express' : 'standard') : null,
        paymentMethod: pick(rand, ['card', 'bank_transfer', 'ussd'] as const, (x) =>
          x === 'card' ? 50 : x === 'bank_transfer' ? 36 : 14,
        ),
        createdAt: created,
        holdExpiresAt: created + 15 * MIN,
        paidAt: null,
        acceptBy: null,
        acceptedAt: null,
        packedAt: null,
        dispatchedAt: null,
        failedAttemptAt: null,
        deliveredAt: null,
        autoConfirmAt: null,
        confirmedAt: null,
        confirmedBy: null,
        declinedAt: null,
        refundedAt: null,
        refundedBecause: null,
        ret: null,
        state: 'pending',
        release: 'not_paid',
        attribution: old
          ? { source: 'untracked', kind: 'untracked', trackingLinkId: null }
          : { source: plan.source, kind: plan.kind, trackingLinkId: linkId },
      };
      orders.push(o);
      // About 9% leave at payment (the 15-minute hold runs out; stock goes back).
      if (rand() < 0.09) continue;
      const paid = created + (1 + Math.floor(rand() * 6)) * MIN;
      if (!at(paid)) {
        o.state = 'pending';
        continue;
      }
      o.paidAt = paid;
      o.acceptBy = paid + 24 * HOUR;
      o.state = 'paid';
      o.release = 'held';
      for (const x of available) {
        const p = KEMI_PRODUCTS.find((pp) => pp.id === x.productId)!;
        const row = x.variantId ?? x.productId;
        move(p, row, -x.quantity, 'order', paid, null, 'An order');
        if ((stock.get(row) ?? 0) <= p.threshold && !restockDue.has(row)) {
          // Kemi reorders; the batch takes 3–12 days (long ones cause stock-outs).
          restockDue.set(row, lagosMidnight(paid) + (3 + Math.floor(rand() * 10)) * DAY);
        }
      }
      // 2% declined by Kemi (refunded in full, stock back).
      if (rand() < 0.02) {
        const when = paid + (1 + rand() * 5) * HOUR;
        if (at(when)) {
          o.declinedAt = when;
          o.refundedAt = when;
          o.refundedBecause = 'declined';
          o.state = 'refunded';
          o.release = 'refunded';
          o.acceptBy = null;
          for (const x of available) {
            const p = KEMI_PRODUCTS.find((pp) => pp.id === x.productId)!;
            move(
              p,
              x.variantId ?? x.productId,
              x.quantity,
              'reservation_released',
              when,
              'Order cancelled',
              'An order',
            );
          }
        }
        continue;
      }
      // Accept: median about 3 hours, the slowest 10% overnight.
      const acceptH = Math.min(22, Math.exp(Math.log(3) + (rand() + rand() + rand() - 1.5) * 1.6));
      const accepted = paid + acceptH * HOUR;
      if (!at(accepted)) continue;
      o.acceptedAt = accepted;
      o.acceptBy = null;
      o.state = 'accepted';
      const packed = accepted + (0.5 + rand() * 3) * HOUR;
      if (!at(packed)) continue;
      o.packedAt = packed;
      if (method === 'pickup') {
        // Ready for pickup at once; collected 0.3–3 days later with the code (delivered and
        // confirmed by the buyer in one step).
        o.dispatchedAt = packed;
        o.state = 'dispatched';
        const collected = packed + (0.3 + rand() * 2.7) * DAY;
        if (!at(collected)) continue;
        o.deliveredAt = collected;
        o.confirmedAt = collected;
        o.confirmedBy = 'buyer';
        o.state = 'confirmed';
        o.release = 'released';
        continue;
      }
      // Dispatch: same day for a third, else next day (Sundays wait).
      const sameDay = rand() < 0.35;
      let dispatched = sameDay
        ? packed + (1 + rand() * 4) * HOUR
        : lagosMidnight(packed) + DAY + (9 + rand() * 8) * HOUR;
      if (lagos(dispatched).wd === 0) dispatched += DAY;
      if (!at(dispatched)) continue;
      o.dispatchedAt = dispatched;
      o.state = 'dispatched';
      // Delivery time: local hours, nationwide days; ~10% late; ~4% a failed attempt first.
      const baseH =
        etaDaysMax === 0 ? 3 + rand() * 5 : etaDaysMax === 2 ? 5 + rand() * 30 : 40 + rand() * 70;
      const late = rand() < 0.1 ? (1 + rand() * 3) * DAY : 0;
      const failed = rand() < 0.04;
      if (failed) {
        const f = dispatched + baseH * HOUR * 0.8;
        if (at(f)) o.failedAttemptAt = f;
      }
      const delivered = dispatched + baseH * HOUR + late + (failed ? DAY : 0);
      if (!at(delivered)) continue;
      o.deliveredAt = delivered;
      o.state = 'delivered';
      o.autoConfirmAt = delivered + (method === 'courier' ? 3 : 5) * DAY;
      // Returns: about 6% (asked within two days of delivery).
      if (rand() < 0.06) {
        const asked = delivered + (0.3 + rand() * 1.5) * DAY;
        if (at(asked)) {
          const reason = pick(
            rand,
            ['not_as_described', 'damaged', 'wrong_item'] as ReturnReason[],
            (x) => (x === 'not_as_described' ? 50 : 25),
          );
          const ret: KemiReturn = {
            createdAt: asked,
            reason,
            note: RETURN_NOTES[reason],
            status: 'requested',
            respondBy: asked + 48 * HOUR,
            approvedAt: null,
            declinedAt: null,
            receivedAt: null,
            refundedAt: null,
          };
          o.ret = ret;
          o.state = 'returned';
          o.autoConfirmAt = null;
          const answered = asked + (2 + rand() * 20) * HOUR;
          if (!at(answered)) continue;
          if (rand() < 0.8) {
            ret.status = 'approved';
            ret.approvedAt = answered;
            const back = answered + (1 + rand() * 3) * DAY;
            if (!at(back)) continue;
            ret.status = 'refunded';
            ret.receivedAt = back;
            ret.refundedAt = back;
            o.refundedAt = back;
            o.refundedBecause = 'returned';
            o.state = 'refunded';
            o.release = 'refunded';
            continue;
          }
          // Declined; the buyer didn't take it to Nexa, so the order confirms itself later.
          ret.status = 'declined';
          ret.declinedAt = answered;
          o.state = 'delivered';
          o.autoConfirmAt = answered + 3 * DAY;
          if (!at(o.autoConfirmAt)) continue;
          o.confirmedAt = o.autoConfirmAt;
          o.confirmedBy = 'auto';
          o.autoConfirmAt = null;
          o.state = 'confirmed';
          o.release = 'released';
          continue;
        }
      }
      // Confirm: about 60% of buyers tap "I've received it"; the rest confirm automatically.
      const confirmed = rand() < 0.6 ? delivered + (0.1 + rand() * 2.5) * DAY : o.autoConfirmAt;
      const by = confirmed === o.autoConfirmAt ? 'auto' : 'buyer';
      if (!at(confirmed)) continue;
      o.confirmedAt = confirmed;
      o.confirmedBy = by;
      o.autoConfirmAt = null;
      o.state = 'confirmed';
      o.release = 'released';
    }
  }
  for (const list of movements.values()) list.reverse(); // newest first
  return { anchor, orders, stock, movements, clicks, links, buyers };
}

/** R6 bank account for the demo vendor's payouts (F7). */
export const KEMI_ACCOUNT = {
  bankCode: '044',
  bankName: 'Access Bank',
  accountName: 'KEMI ADEBAYO',
  accountNumber: '0098765432',
};
