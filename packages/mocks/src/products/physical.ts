import {
  LOW_STOCK_DEFAULT,
  PRODUCT_MIN_PRICE_KOBO,
  VARIANT_COMBINATIONS_MAX,
  VARIANT_OPTIONS_MAX,
  VARIANT_VALUES_MAX,
  type Availability,
  type Category,
  type DeliveryArea,
  type DeliveryOption,
  type ImageVariants,
  type PhysicalDetails,
  type ProductPhoto,
  type PublicPhysical,
  type SizeClass,
  type StockMovementReason,
  type StockStatus,
  type VariantInput,
  type VariantOption,
} from '@nexa/api-contract';

import { coverVariants } from '../fixtures/image-variants';

/**
 * R4 (proposed): physical listings, variants and stock, as the server keeps them. Pure
 * helpers; the products mock stores a `PhysicalRecord` on each physical product and the
 * physical mock (physical/server.ts) runs the inventory endpoints. Stock is the server's
 * truth: availability, low stock and "From ₦X" are worked out here, never in the app.
 */

// ── Data ─────────────────────────────────────────────────────────────────────

/** R4-6: the allowlist. Slugs shared with digital categories keep search filters joined up. */
export const PHYSICAL_CATEGORIES: (Category & { description: string })[] = [
  {
    id: 'pcat_fashion',
    slug: 'fashion',
    name: 'Fashion',
    description: 'Clothes, shoes, bags and jewellery.',
  },
  {
    id: 'pcat_hair',
    slug: 'hair-wigs',
    name: 'Hair & wigs',
    description: 'Wigs, bundles, extensions and hair tools.',
  },
  {
    id: 'pcat_beauty',
    slug: 'beauty',
    name: 'Beauty & skincare',
    description: 'Cosmetics only: makeup, skincare and fragrance (no medicines or supplements).',
  },
  {
    id: 'pcat_phones',
    slug: 'phones-accessories',
    name: 'Phones & accessories',
    description: 'Phones, cases, chargers and earpieces.',
  },
  {
    id: 'pcat_electronics',
    slug: 'electronics-accessories',
    name: 'Electronics accessories',
    description: 'Cables, power banks, speakers and small gadgets.',
  },
  {
    id: 'pcat_home',
    slug: 'home-living',
    name: 'Home & living',
    description: 'Décor, kitchenware, bedding and storage.',
  },
  {
    id: 'pcat_books',
    slug: 'books',
    name: 'Books',
    description: 'Printed books, notebooks and planners.',
  },
  {
    id: 'pcat_crafts',
    slug: 'arts-crafts',
    name: 'Arts & crafts',
    description: 'Handmade pieces, paintings, beads and craft supplies.',
  },
  {
    id: 'pcat_thrift',
    slug: 'thrift',
    name: 'Thrift',
    description: 'Pre-loved clothes and items in good condition.',
  },
  {
    id: 'pcat_kids',
    slug: 'kids-baby',
    name: 'Kids & baby',
    description: 'Clothes, toys and nursery items.',
  },
  {
    id: 'pcat_sports',
    slug: 'sports-gear',
    name: 'Sports gear',
    description: 'Jerseys, boots, gym and outdoor gear.',
  },
];

/** The server's words under the category picker. */
export const PHYSICAL_NOT_ALLOWED = [
  'Food and drink',
  'Drugs, medicine and supplements',
  'Adult products',
];

/** Slugs that are refused with CATEGORY_NOT_ALLOWED (as a seller might send them). */
const REFUSED_SLUGS = new Set(['food', 'food-items', 'drinks', 'medicine', 'supplements', 'adult']);

export function physicalCategory(slug: string | null | undefined) {
  return PHYSICAL_CATEGORIES.find((c) => c.slug === slug) ?? null;
}

export function physicalCategoryRefused(slug: string) {
  return REFUSED_SLUGS.has(slug) || !physicalCategory(slug);
}

const STATES = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'FCT (Abuja)',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
];

/**
 * R5: areas (LGAs) for the address form in the busiest states; other states take free text
 * (the real list comes from the server).
 */
const LGAS: Record<string, string[]> = {
  lagos: [
    'Agege',
    'Ajeromi-Ifelodun',
    'Alimosho',
    'Amuwo-Odofin',
    'Apapa',
    'Badagry',
    'Epe',
    'Eti-Osa',
    'Ibeju-Lekki',
    'Ifako-Ijaiye',
    'Ikeja',
    'Ikorodu',
    'Kosofe',
    'Lagos Island',
    'Lagos Mainland',
    'Mushin',
    'Ojo',
    'Oshodi-Isolo',
    'Shomolu',
    'Surulere',
  ],
  fct: ['Abaji', 'Abuja Municipal', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali'],
  rivers: ['Eleme', 'Obio-Akpor', 'Okrika', 'Oyigbo', 'Port Harcourt'],
  oyo: ['Akinyele', 'Egbeda', 'Ibadan North', 'Ibadan North-East', 'Ibadan South-West', 'Oluyole'],
};

export const DELIVERY_AREAS: DeliveryArea[] = STATES.map((name) => {
  const slug = name === 'FCT (Abuja)' ? 'fct' : name.toLowerCase().replace(/\s+/g, '-');
  return LGAS[slug] ? { slug, name, lgas: LGAS[slug] } : { slug, name };
});

export const SIZE_CLASSES: SizeClass[] = ['small', 'medium', 'large', 'bulky'];

// ── Records ──────────────────────────────────────────────────────────────────

export type VariantRecord = {
  id: string;
  options: Record<string, string>;
  priceKobo: number | null;
  stock: number;
};

export type MovementRecord = {
  id: string;
  /** The stock row: the product id (no variants) or a variant id. */
  itemId: string;
  delta: number;
  stockAfter: number;
  reason: StockMovementReason;
  note: string | null;
  by: string;
  createdAt: string;
};

export type PhysicalRecord = {
  /** Photo asset ids in order (0 is the cover). */
  photoIds: string[];
  /** Used when there are no variants. */
  stock: number;
  lowStockThreshold: number;
  sizeClass: SizeClass | null;
  delivery: { useStoreDefaults: boolean; options: DeliveryOption[] };
  options: VariantOption[];
  variants: VariantRecord[];
  version: number;
  movements: MovementRecord[];
};

export function freshPhysical(defaults: DeliveryOption[]): PhysicalRecord {
  return {
    photoIds: [],
    stock: 0,
    lowStockThreshold: LOW_STOCK_DEFAULT,
    sizeClass: null,
    delivery: { useStoreDefaults: true, options: defaults.map(withLabel) },
    options: [],
    variants: [],
    version: 1,
    movements: [],
  };
}

// ── Stock ────────────────────────────────────────────────────────────────────

export type StockRow = {
  itemId: string;
  variantId: string | null;
  label: string | null;
  stock: number;
};

export function variantLabel(options: VariantOption[], values: Record<string, string>) {
  return options.map((o) => values[o.name] ?? '').join(' · ');
}

/** One row per variant, or one for the product. */
export function stockRows(productId: string, phys: PhysicalRecord): StockRow[] {
  if (phys.variants.length === 0) {
    return [{ itemId: productId, variantId: null, label: null, stock: phys.stock }];
  }
  return phys.variants.map((v) => ({
    itemId: v.id,
    variantId: v.id,
    label: variantLabel(phys.options, v.options),
    stock: v.stock,
  }));
}

/** Units on hand across the rows (server side; the app never adds stock up). */
export function totalStock(productId: string, phys: PhysicalRecord) {
  return stockRows(productId, phys).reduce((sum, r) => sum + r.stock, 0);
}

export function stockStatus(stock: number, threshold: number): StockStatus {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= threshold) return 'low_stock';
  return 'in_stock';
}

/** R4-5: buyers see "Only N left" at or below the threshold, never exact counts above it. */
export function availability(available: number, threshold: number): Availability {
  if (available <= 0) return { state: 'sold_out', left: null, label: 'Sold out' };
  if (available <= threshold) {
    return { state: 'low_stock', left: available, label: `Only ${available} left` };
  }
  return { state: 'in_stock', left: null, label: 'In stock' };
}

// ── Prices ───────────────────────────────────────────────────────────────────

/** The lowest price a buyer can pay, and whether variants differ ("From ₦X"). */
export function priceSpan(basePriceKobo: number | null, phys: PhysicalRecord) {
  if (phys.variants.length === 0 || basePriceKobo === null) {
    return { lowestKobo: basePriceKobo, priceFrom: false };
  }
  const prices = phys.variants.map((v) => v.priceKobo ?? basePriceKobo);
  const lowest = Math.min(...prices);
  return { lowestKobo: lowest, priceFrom: prices.some((p) => p !== lowest) };
}

// ── Delivery ─────────────────────────────────────────────────────────────────

// Manual grouping: the mock also runs inside the app (Hermes), where locales vary.
const naira = (kobo: number) => {
  const whole = Math.floor(kobo / 100);
  const rest = kobo % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `₦${grouped}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
};

function areaWords(slugs: string[]) {
  const names = slugs.map((s) => DELIVERY_AREAS.find((a) => a.slug === s)?.name ?? s);
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

/** The server's one line for buyers. */
export function deliveryLabel(o: DeliveryOption) {
  const where =
    o.kind === 'campus_pickup'
      ? `Campus pickup point${(o.pickupPointIds?.length ?? 0) > 1 ? 's' : ''}`
      : o.kind === 'hostel_delivery'
        ? 'Hostel delivery on campus'
        : o.kind === 'pickup'
          ? `Pickup in ${areaWords(o.areas)}`
          : o.kind === 'local_delivery'
            ? `Delivery in ${areaWords(o.areas)}`
            : 'Delivery anywhere in Nigeria';
  const fee = o.fee ? naira(o.fee.amountKobo) : 'Free';
  const days = o.etaDays
    ? o.etaDays.min === o.etaDays.max
      ? ` · ${o.etaDays.min} day${o.etaDays.min === 1 ? '' : 's'}`
      : ` · ${o.etaDays.min}–${o.etaDays.max} days`
    : '';
  return `${where} · ${fee}${days}`;
}

export function withLabel(o: DeliveryOption): DeliveryOption {
  return { ...o, label: deliveryLabel(o) };
}

/** R7: where a verified student seller may offer campus options (null: not a student). */
export type CampusDeliveryContext = { campusId: string; pointIds: Set<string> } | null;

export const NOT_A_STUDENT_MESSAGE =
  'Verify your student status first to offer campus pickup or hostel delivery.';

/** Checks delivery options as a seller sent them; returns the message or null. */
export function deliveryProblem(options: unknown, campus?: CampusDeliveryContext): string | null {
  return deliveryIssue(options, campus)?.message ?? null;
}

const CAMPUS_KINDS = ['campus_pickup', 'hostel_delivery'];

/** Like deliveryProblem, with the error code (NOT_A_STUDENT for campus options). */
export function deliveryIssue(
  options: unknown,
  campus?: CampusDeliveryContext,
): { code: string; message: string } | null {
  const problem = (message: string) => ({ code: 'VALIDATION_ERROR', message });
  if (!Array.isArray(options) || options.length < 1 || options.length > 3) {
    return problem('Add 1 to 3 delivery options.');
  }
  const areaSlugs = new Set(DELIVERY_AREAS.map((a) => a.slug));
  for (const raw of options as DeliveryOption[]) {
    if (raw && CAMPUS_KINDS.includes(raw.kind)) {
      if (!campus) return { code: 'NOT_A_STUDENT', message: NOT_A_STUDENT_MESSAGE };
      const campusIssue = campusOptionProblem(raw, campus);
      if (campusIssue) return problem(campusIssue);
      continue;
    }
    const msg = plainOptionProblem(raw, areaSlugs);
    if (msg) return problem(msg);
  }
  return null;
}

function campusOptionProblem(
  raw: DeliveryOption,
  campus: NonNullable<CampusDeliveryContext>,
): string | null {
  if (raw.kind === 'campus_pickup') {
    const ids = raw.pickupPointIds ?? [];
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 6) {
      return 'Choose 1 to 6 pickup points.';
    }
    if (ids.some((id) => !campus.pointIds.has(id))) {
      return 'Choose pickup points on your campus from the list.';
    }
  } else {
    const h = raw.hostels;
    if (!h || h.campusId !== campus.campusId) return 'Choose hostels on your own campus.';
    if (
      !Array.isArray(h.hostels) ||
      h.hostels.length < 1 ||
      h.hostels.length > 30 ||
      h.hostels.some((n) => typeof n !== 'string' || !n.trim() || n.length > 60)
    ) {
      return 'Add 1 to 30 hostel names (no room numbers).';
    }
  }
  return feeAndNoteProblem(raw);
}

function plainOptionProblem(raw: DeliveryOption, areaSlugs: Set<string>): string | null {
  {
    if (!raw || !['pickup', 'local_delivery', 'nationwide'].includes(raw.kind)) {
      return 'Choose pickup, local delivery or nationwide.';
    }
    if (!Array.isArray(raw.areas) || raw.areas.some((a) => !areaSlugs.has(a))) {
      return 'Choose areas from the list.';
    }
    if (raw.kind !== 'nationwide' && raw.areas.length === 0) {
      return raw.kind === 'pickup' ? 'Say where buyers pick up.' : 'Choose where you deliver.';
    }
  }
  return feeAndNoteProblem(raw);
}

function feeAndNoteProblem(raw: DeliveryOption): string | null {
  {
    if (
      raw.fee !== null &&
      (raw.fee === undefined ||
        !Number.isSafeInteger(raw.fee.amountKobo) ||
        raw.fee.amountKobo < 0 ||
        raw.fee.currency !== 'NGN')
    ) {
      return 'Delivery fees are whole kobo in NGN (or free).';
    }
    if (
      raw.etaDays !== null &&
      (raw.etaDays === undefined ||
        !Number.isInteger(raw.etaDays.min) ||
        !Number.isInteger(raw.etaDays.max) ||
        raw.etaDays.min < 0 ||
        raw.etaDays.max < raw.etaDays.min ||
        raw.etaDays.max > 30)
    ) {
      return 'Delivery days are 0 to 30, the first no more than the second.';
    }
    if (raw.note != null && (typeof raw.note !== 'string' || raw.note.length > 140)) {
      return 'Notes can be up to 140 characters.';
    }
  }
  return null;
}

export function cleanDelivery(options: DeliveryOption[]): DeliveryOption[] {
  return options.map((o) =>
    withLabel({
      kind: o.kind,
      areas: o.kind === 'nationwide' ? [] : [...new Set(o.areas)],
      fee: o.fee ? { amountKobo: o.fee.amountKobo, currency: 'NGN' } : null,
      etaDays: o.etaDays ? { min: o.etaDays.min, max: o.etaDays.max } : null,
      note: o.note?.trim() || null,
      ...(o.kind === 'campus_pickup'
        ? { pickupPointIds: [...new Set(o.pickupPointIds ?? [])] }
        : {}),
      ...(o.kind === 'hostel_delivery' && o.hostels
        ? {
            hostels: {
              campusId: o.hostels.campusId,
              hostels: [...new Set(o.hostels.hostels.map((n) => n.trim()))],
              fee: o.fee ? { amountKobo: o.fee.amountKobo, currency: 'NGN' as const } : null,
            },
          }
        : {}),
    }),
  );
}

/** Does the product deliver to (or offer pickup in) this area? */
export function deliversTo(phys: PhysicalRecord, area: string) {
  return phys.delivery.options.some((o) => o.kind === 'nationwide' || o.areas.includes(area));
  // R7: campus options have no areas; the quotes offer them by campus instead.
}

// ── Variants ─────────────────────────────────────────────────────────────────

export type VariantProblem = { code: string; message: string; status: number };

const limitProblem: VariantProblem = {
  status: 400,
  code: 'VARIANT_LIMIT',
  message: `Up to ${VARIANT_OPTIONS_MAX} options with ${VARIANT_VALUES_MAX} choices each, and ${VARIANT_COMBINATIONS_MAX} combinations in all.`,
};

/** Checks a PUT …/variants body. Returns the problem, or the cleaned options and variants. */
export function checkVariants(
  options: unknown,
  variants: unknown,
): { problem: VariantProblem } | { options: VariantOption[]; variants: VariantInput[] } {
  if (!Array.isArray(options) || !Array.isArray(variants)) {
    return {
      problem: { status: 400, code: 'VALIDATION_ERROR', message: 'Send options and variants.' },
    };
  }
  if (options.length > VARIANT_OPTIONS_MAX) return { problem: limitProblem };
  const cleanOptions: VariantOption[] = [];
  for (const o of options as VariantOption[]) {
    const name = typeof o?.name === 'string' ? o.name.trim() : '';
    if (!name || name.length > 20 || !Array.isArray(o.values) || o.values.length < 1) {
      return {
        problem: {
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'Each option needs a name and at least one choice.',
        },
      };
    }
    if (o.values.length > VARIANT_VALUES_MAX) return { problem: limitProblem };
    const values = o.values.map((v) => (typeof v === 'string' ? v.trim() : ''));
    if (values.some((v) => !v || v.length > 20)) {
      return {
        problem: {
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'Choices are 1 to 20 characters.',
        },
      };
    }
    if (new Set(values.map((v) => v.toLowerCase())).size !== values.length) {
      return {
        problem: {
          status: 400,
          code: 'DUPLICATE_VARIANT',
          message: `“${name}” has the same choice twice.`,
        },
      };
    }
    if (cleanOptions.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return {
        problem: {
          status: 400,
          code: 'DUPLICATE_VARIANT',
          message: 'Two options have the same name.',
        },
      };
    }
    cleanOptions.push({ name, values });
  }
  if (cleanOptions.length === 0) {
    if (variants.length > 0) {
      return {
        problem: {
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'Add an option before adding variants.',
        },
      };
    }
    return { options: [], variants: [] };
  }
  if (variants.length > VARIANT_COMBINATIONS_MAX) return { problem: limitProblem };
  const seen = new Set<string>();
  const clean: VariantInput[] = [];
  for (const v of variants as VariantInput[]) {
    const values: Record<string, string> = {};
    for (const o of cleanOptions) {
      const value = v?.options?.[o.name];
      if (typeof value !== 'string' || !o.values.includes(value.trim())) {
        return {
          problem: {
            status: 400,
            code: 'VALIDATION_ERROR',
            message: `Choose a ${o.name.toLowerCase()} for every row.`,
          },
        };
      }
      values[o.name] = value.trim();
    }
    const key = cleanOptions.map((o) => values[o.name]!.toLowerCase()).join('|');
    if (seen.has(key)) {
      return {
        problem: {
          status: 400,
          code: 'DUPLICATE_VARIANT',
          message: `Two rows are both ${variantLabel(cleanOptions, values)}.`,
        },
      };
    }
    seen.add(key);
    if (!Number.isSafeInteger(v.stock) || v.stock < 0) {
      return {
        problem: { status: 400, code: 'STOCK_NEGATIVE', message: 'Stock can’t go below 0.' },
      };
    }
    if (v.price !== null && v.price !== undefined) {
      if (!Number.isSafeInteger(v.price.amountKobo) || v.price.currency !== 'NGN') {
        return {
          problem: {
            status: 400,
            code: 'VALIDATION_ERROR',
            message: 'Prices are whole kobo in NGN.',
          },
        };
      }
      if (v.price.amountKobo < PRODUCT_MIN_PRICE_KOBO) {
        return {
          problem: {
            status: 400,
            code: 'PRICE_BELOW_MINIMUM',
            message: 'The lowest price is ₦100.',
          },
        };
      }
    }
    clean.push({
      ...(v.id ? { id: v.id } : {}),
      options: values,
      price: v.price ? { amountKobo: v.price.amountKobo, currency: 'NGN' } : null,
      stock: v.stock,
    });
  }
  return { options: cleanOptions, variants: clean };
}

// ── Views ────────────────────────────────────────────────────────────────────

export type PhotoSource = {
  id: string;
  status: ProductPhoto['status'];
  url: string | null;
};

export function ownDetails(
  productId: string,
  phys: PhysicalRecord,
  photos: PhotoSource[],
  reservedOf: (itemId: string) => number,
): PhysicalDetails {
  const rows = stockRows(productId, phys);
  const available = rows.reduce((sum, r) => sum + Math.max(0, r.stock - reservedOf(r.itemId)), 0);
  return {
    photos: photos.map((p, position) => ({
      id: p.id,
      status: p.status,
      image: p.status === 'ready' ? coverVariants(p.url) : null,
      position,
    })),
    stock: phys.variants.length === 0 ? phys.stock : null,
    stockStatus: stockStatus(available, phys.lowStockThreshold),
    lowStockThreshold: phys.lowStockThreshold,
    sizeClass: phys.sizeClass,
    delivery: { useStoreDefaults: phys.delivery.useStoreDefaults, options: phys.delivery.options },
    options: phys.options,
    variants: phys.variants.map((v) => ({
      id: v.id,
      options: v.options,
      label: variantLabel(phys.options, v.options),
      price: v.priceKobo === null ? null : { amountKobo: v.priceKobo, currency: 'NGN' },
      stock: v.stock,
      status: stockStatus(Math.max(0, v.stock - reservedOf(v.id)), phys.lowStockThreshold),
    })),
    version: phys.version,
  };
}

/** What buyers see. Reserved units are not available (they may come back in 15 minutes). */
export function publicDetails(
  productId: string,
  basePriceKobo: number,
  phys: PhysicalRecord,
  photoUrls: string[],
  reservedOf: (itemId: string) => number,
  restockAlert?: boolean,
): PublicPhysical {
  const available = (itemId: string, stock: number) => Math.max(0, stock - reservedOf(itemId));
  const total = stockRows(productId, phys).reduce(
    (sum, r) => sum + available(r.itemId, r.stock),
    0,
  );
  return {
    photos: photoUrls.flatMap((u) => {
      const v = coverVariants(u);
      return v ? [v as ImageVariants] : [];
    }),
    availability: availability(total, phys.lowStockThreshold),
    options: phys.options,
    variants: phys.variants.map((v) => ({
      id: v.id,
      options: v.options,
      label: variantLabel(phys.options, v.options),
      price: { amountKobo: v.priceKobo ?? basePriceKobo, currency: 'NGN' },
      availability: availability(available(v.id, v.stock), phys.lowStockThreshold),
    })),
    // R7: hostel names stay off public pages (buyers choose one at checkout); the label says
    // "Hostel delivery on campus".
    delivery: phys.delivery.options.map((o) => {
      if (o.kind !== 'hostel_delivery') return o;
      const { hostels: _hidden, ...rest } = o;
      return rest;
    }),
    ...(restockAlert === undefined ? {} : { restockAlert }),
  };
}
