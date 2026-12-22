import type { DeliveryOption } from '@nexa/api-contract';

import {
  withLabel,
  type MovementRecord,
  type PhysicalRecord,
  type VariantRecord,
} from '../products/physical';
import type { AssetRecord, ProductRecord } from './products';

/**
 * R4 fixtures (proposed, `physicalProducts`): Adaeze also sells a few physical things, in
 * every stock state — in stock, variants with "From ₦X" and a sold-out size, low stock, sold
 * out, a draft and an unpublished listing (stock kept). Ids `prd_p01`…; hidden from buyers
 * while the flag is off. Dates are fixed like the other product fixtures.
 */

const DAY = 86_400_000;
const NEWEST = Date.parse('2026-11-27T09:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const ngn = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });

const ADAEZE_DELIVERY: DeliveryOption[] = [
  withLabel({
    kind: 'pickup',
    areas: ['lagos'],
    fee: null,
    etaDays: null,
    note: 'Yaba, weekdays after 4pm.',
  }),
  withLabel({
    kind: 'local_delivery',
    areas: ['lagos'],
    fee: { amountKobo: 250_000, currency: 'NGN' },
    etaDays: { min: 1, max: 2 },
    note: null,
  }),
  withLabel({
    kind: 'nationwide',
    areas: [],
    fee: { amountKobo: 500_000, currency: 'NGN' },
    etaDays: { min: 3, max: 5 },
    note: null,
  }),
];

type Seed = {
  n: string;
  title: string;
  description: string;
  price: number;
  category: string;
  state: ProductRecord['state'];
  photos: number;
  stock?: number;
  threshold?: number;
  sizeClass?: PhysicalRecord['sizeClass'];
  options?: PhysicalRecord['options'];
  variants?: (Omit<VariantRecord, 'priceKobo'> & { price?: number })[];
  tags?: string[];
  sales?: number;
  /** Days before NEWEST. */
  age: number;
};

const seeds: Seed[] = [
  {
    n: '01',
    title: 'Ankara tote bag',
    description:
      'Roomy tote in bold Ankara with a zip pocket inside. Fits a laptop up to 14 inches.',
    price: 8_500,
    category: 'fashion',
    state: 'live',
    photos: 3,
    stock: 12,
    sizeClass: 'small',
    tags: ['ankara', 'bag'],
    sales: 9,
    age: 2,
  },
  {
    n: '02',
    title: 'Adire wrap dress',
    description: 'Hand-dyed adire wrap dress. Ties at the waist; true to size.',
    price: 18_000,
    category: 'fashion',
    state: 'live',
    photos: 4,
    sizeClass: 'small',
    options: [
      { name: 'Size', values: ['S', 'M', 'L'] },
      { name: 'Colour', values: ['Indigo', 'Rust'] },
    ],
    variants: [
      { id: 'var_p02_s_indigo', options: { Size: 'S', Colour: 'Indigo' }, stock: 5 },
      { id: 'var_p02_s_rust', options: { Size: 'S', Colour: 'Rust' }, stock: 4 },
      { id: 'var_p02_m_indigo', options: { Size: 'M', Colour: 'Indigo' }, stock: 6 },
      { id: 'var_p02_m_rust', options: { Size: 'M', Colour: 'Rust' }, stock: 2 },
      { id: 'var_p02_l_indigo', options: { Size: 'L', Colour: 'Indigo' }, stock: 0, price: 19_500 },
      { id: 'var_p02_l_rust', options: { Size: 'L', Colour: 'Rust' }, stock: 3, price: 19_500 },
    ],
    tags: ['adire', 'dress'],
    sales: 14,
    age: 4,
  },
  {
    n: '03',
    title: 'Hand-dyed adire fabric, 2 yards',
    description: 'Cotton adire in indigo, dyed in Abeokuta. Each piece is a little different.',
    price: 6_000,
    category: 'arts-crafts',
    state: 'live',
    photos: 2,
    stock: 2,
    sizeClass: 'small',
    tags: ['adire', 'fabric'],
    sales: 21,
    age: 6,
  },
  {
    n: '04',
    title: 'Leather slippers, handmade',
    description: 'Handmade leather slippers from Kano. Sizes run small: order one size up.',
    price: 12_000,
    category: 'fashion',
    state: 'live',
    photos: 2,
    stock: 0,
    sizeClass: 'small',
    tags: ['shoes', 'leather'],
    sales: 30,
    age: 9,
  },
  {
    n: '05',
    title: 'Beaded necklace',
    description: '',
    price: 4_500,
    category: 'arts-crafts',
    state: 'draft',
    photos: 0,
    stock: 5,
    age: 1,
  },
  {
    n: '06',
    title: 'Ankara kaftan',
    description: 'Loose-fit kaftan for men, one size.',
    price: 22_000,
    category: 'fashion',
    state: 'unpublished',
    photos: 1,
    stock: 4,
    sizeClass: 'medium',
    sales: 3,
    age: 20,
  },
];

function toRecord(seed: Seed): ProductRecord {
  const id = `prd_p${seed.n}`;
  const created = NEWEST - seed.age * DAY;
  const photos: AssetRecord[] = Array.from({ length: seed.photos }, (_, i) => ({
    id: `ast_p${seed.n}_photo${i + 1}`,
    kind: 'photo',
    fileName: `photo-${i + 1}.jpg`,
    contentType: 'image/jpeg',
    sizeBytes: 420_000,
    createdAt: iso(created),
    completedAt: iso(created),
    status: 'ready',
    rejectionReason: null,
    pageCount: null,
    durationSeconds: null,
    storageUri: `https://picsum.photos/seed/nexa-phys-${seed.n}-${i + 1}/800/600`,
  }));
  const variants: VariantRecord[] = (seed.variants ?? []).map((v) => ({
    id: v.id,
    options: v.options,
    priceKobo: v.price ? v.price * 100 : null,
    stock: v.stock,
  }));
  const rows = variants.length
    ? variants.map((v) => ({ itemId: v.id, stock: v.stock }))
    : [{ itemId: id, stock: seed.stock ?? 0 }];
  const movements: MovementRecord[] = rows.flatMap((r, i) => {
    const first: MovementRecord = {
      id: `mov_p${seed.n}_${i}_a`,
      itemId: r.itemId,
      delta: r.stock + 3,
      stockAfter: r.stock + 3,
      reason: 'listing_created',
      note: null,
      by: 'You',
      createdAt: iso(created - DAY),
    };
    const sold: MovementRecord = {
      id: `mov_p${seed.n}_${i}_b`,
      itemId: r.itemId,
      delta: -3,
      stockAfter: r.stock,
      reason: 'sold_elsewhere',
      note: 'Sold at the Yaba pop-up',
      by: 'You',
      createdAt: iso(created + DAY / 2),
    };
    return seed.state === 'draft'
      ? [{ ...first, delta: r.stock, stockAfter: r.stock }]
      : [sold, first];
  });
  const physical: PhysicalRecord = {
    photoIds: photos.map((p) => p.id),
    stock: variants.length ? 0 : (seed.stock ?? 0),
    lowStockThreshold: seed.threshold ?? 3,
    sizeClass: seed.sizeClass ?? null,
    delivery: { useStoreDefaults: true, options: ADAEZE_DELIVERY },
    options: seed.options ?? [],
    variants,
    version: 1,
    movements: movements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
  const live = seed.state !== 'draft';
  return {
    id,
    slug: seed.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
    storeSlug: 'adaezeprints',
    typeCode: 'H1',
    contentMode: 'PHYSICAL',
    state: seed.state,
    visibility: 'public',
    title: seed.title,
    description: seed.description,
    categorySlug: seed.category,
    tags: seed.tags ?? [],
    price: ngn(seed.price),
    compareAtPrice: null,
    featured: false,
    coverUrl: photos[0]?.storageUri ?? null,
    coverAssetId: photos[0]?.id ?? null,
    mainAssetId: null,
    previewAssetId: null,
    previousMainAssetId: null,
    linkUrl: null,
    previewPages: 0,
    previewClipUrl: null,
    rightsDeclaredAt: null,
    salesCount: seed.sales ?? 0,
    assets: photos,
    publishedAt: live ? iso(created) : null,
    createdAt: iso(created - DAY),
    updatedAt: iso(created + DAY / 2),
    physical,
  };
}

/** Fresh copies each call. */
export function physicalRecordsFresh(): ProductRecord[] {
  return seeds.map(toRecord);
}
