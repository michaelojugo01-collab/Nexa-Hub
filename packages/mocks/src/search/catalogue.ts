import type { ContentMode, ProductState, ProductVisibility } from '@nexa/api-contract';

import { categories } from '../fixtures/categories';
import { mainFileFor, type AssetRecord, type ProductRecord } from '../fixtures/products';
import { findProductType } from '../fixtures/product-types';
import { slugify } from '../fixtures/slugify';
import { reservedSlugs, type StoreRecord } from '../fixtures/stores';

/**
 * A large, realistic, deterministic catalogue for testing search, filters and scrolling (F10):
 * the same seed gives the same stores and products every run. Read-only: the products and
 * stores mocks overlay their own changes on top (copy on write), so nothing here is persisted.
 *
 * Mixed in on purpose, to prove they never show up in public lists: private stores, and
 * unlisted, draft, pending-review and unpublished products.
 */

export type CatalogueOptions = {
  products?: number;
  stores?: number;
  seed?: number;
  /** Publish dates and sales are relative to this (rounded down to the hour). */
  now?: number;
};

export type Catalogue = {
  stores: StoreRecord[];
  products: ProductRecord[];
  /** Generated sales in the last 7 days, per product id (trending). */
  recentSales: Map<string, number>;
};

export const DEFAULT_CATALOGUE_PRODUCTS = 5000;
export const DEFAULT_CATALOGUE_STORES = 500;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** mulberry32: small, fast, deterministic. */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Rand = () => number;
const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;

const FIRST_NAMES = [
  'Tolu',
  'Chioma',
  'Emeka',
  'Aisha',
  'Kemi',
  'Bisi',
  'Ngozi',
  'Femi',
  'Ifeoma',
  'Musa',
  'Zainab',
  'Kunle',
  'Halima',
  'Uche',
  'Yemi',
  'Funke',
  'Obinna',
  'Amina',
  'Seyi',
  'Tobi',
  'Damilola',
  'Chinedu',
  'Hauwa',
  'Ibrahim',
  'Bola',
  'Nkechi',
  'Segun',
  'Fatima',
  'Ada',
  'Ebuka',
  'Titi',
  'Sani',
  'Ronke',
  'Kelechi',
  'Yusuf',
  'Ireti',
  'Chidinma',
  'Dayo',
  'Efe',
  'Osas',
  'Temi',
  'Gbenga',
  'Nneka',
  'Bayo',
  'Lola',
  'Ikenna',
  'Rukayat',
  'Oge',
  'Wale',
];

const PLACES = [
  ['Yaba', 'Lagos'],
  ['Lekki', 'Lagos'],
  ['Ikeja', 'Lagos'],
  ['Surulere', 'Lagos'],
  ['Ikorodu', 'Lagos'],
  ['Wuse', 'Abuja'],
  ['Garki', 'Abuja'],
  ['Gwarinpa', 'Abuja'],
  ['Bodija', 'Ibadan'],
  ['Independence Layout', 'Enugu'],
  ['Nassarawa', 'Kano'],
  ['New Owerri', 'Owerri'],
  ['Marian', 'Calabar'],
  ['Rayfield', 'Jos'],
  ['GRA', 'Benin City'],
  ['Barnawa', 'Kaduna'],
  ['Rumuola', 'Port Harcourt'],
  ['Oke-Ilewo', 'Abeokuta'],
  ['Tanke', 'Ilorin'],
  ['Ewet', 'Uyo'],
  ['Effurun', 'Warri'],
  ['Nsukka', 'Enugu'],
] as const;

const CITY_WORDS = [
  'Lagos',
  'Abuja',
  'Ibadan',
  'Enugu',
  'Kano',
  'Owerri',
  'Jos',
  'PH',
  'Naija',
  'Eko',
];

/** Per category: store name words, product subjects and the product types that fit. */
const CATEGORY_DATA: Record<
  string,
  { nouns: string[]; subjects: string[]; types: string[]; tags: string[] }
> = {
  fashion: {
    nouns: ['Stitches', 'Couture', 'Styles', 'Fabrics', 'Wardrobe', 'Threads', 'Atelier'],
    subjects: [
      'Aso Ebi Styles',
      'Asoebi Lace Styles',
      'Aso-Ebi Bridal Train',
      'Ankara Sewing Patterns',
      'Agbada Cutting',
      'Gele Tying',
      'Adire Dyeing',
      'Okrika Thrift Business',
      'Owambe Outfit',
      'Kaftan Patterns',
      'Senator Wear Patterns',
      'Kids Ankara Styles',
      'Fashion Illustration',
      'Bead Making',
      'Ileya Outfit Ideas',
    ],
    types: ['A1', 'A3', 'A6', 'A11', 'A2'],
    tags: ['fashion', 'sewing', 'ankara', 'aso-ebi', 'tailoring'],
  },
  education: {
    nouns: ['Academy', 'Tutors', 'Prep', 'Classroom', 'Scholars', 'Study Hub', 'Lessons'],
    subjects: [
      'JAMB Physics',
      'JAMB Chemistry',
      'WAEC Mathematics',
      'WAEC English',
      'NECO Biology',
      'Post-UTME Prep',
      'JSS1 Lesson Notes',
      'Primary 4 Lesson Plans',
      'Further Maths Formulas',
      'Economics Revision',
      'Literature-in-English Texts',
      'IELTS Prep for Nigerians',
      'Government Revision',
      'Commerce Notes',
      'WASSCE Physics Practicals',
    ],
    types: ['A10', 'A6', 'A1', 'A11'],
    tags: ['exam-prep', 'jamb', 'waec', 'study', 'secondary-school'],
  },
  tech: {
    nouns: ['Labs', 'Code', 'Dev', 'Digital', 'Tech', 'Systems', 'Byte'],
    subjects: [
      'React Native Starter',
      'Python for Beginners',
      'Flutter UI Kit',
      'Paystack Integration',
      'Data Analysis with Python',
      'ChatGPT Prompts for Business',
      'Next.js Landing Page',
      'Laravel Admin',
      'Cybersecurity Basics',
      'AI Prompts for Content Creators',
      'Node.js API',
      'WordPress Theme',
      'Figma to Code',
    ],
    types: ['A8', 'A9', 'A6', 'A1', 'A2'],
    tags: ['coding', 'software', 'ai', 'developer', 'tech'],
  },
  music: {
    nouns: ['Beats', 'Sounds', 'Studio', 'Records', 'Music', 'Audio'],
    subjects: [
      'Afrobeats Drum Kit',
      'Amapiano Log Drum Samples',
      'Gospel Piano Chords',
      'Highlife Guitar Loops',
      'Afrobeat Instrumentals',
      'Fuji Percussion Loops',
      'Mixing Vocals',
      'Talking Drum Samples',
      'Street Pop Beats',
      'Music Business in Naija',
      'Juju Guitar Licks',
    ],
    types: ['A4', 'A6', 'A1'],
    tags: ['music', 'beats', 'afrobeats', 'production', 'samples'],
  },
  food: {
    nouns: ['Kitchen', 'Recipes', 'Chops', 'Pot', 'Cuisine', 'Bakery'],
    subjects: [
      'Jollof Rice Recipe',
      'Small Chops Business',
      'Puff Puff and Chin Chin',
      'Suya Spice',
      'Nigerian Soups Recipe',
      'Akara and Moi Moi',
      'Baking for Beginners',
      'Catering Price List',
      'Healthy Naija Meals',
      'Owambe Party Jollof',
      'Sallah Ram Recipes',
      'Pepper Soup Recipe',
      'Zobo Drink Business',
    ],
    types: ['A1', 'A6', 'A11', 'A7'],
    tags: ['food', 'recipes', 'cooking', 'nigerian-food', 'catering'],
  },
  beauty: {
    nouns: ['Glow', 'Beauty', 'Hair Studio', 'Skin', 'Glam', 'Naturals'],
    subjects: [
      'Natural Hair Care',
      'Braids Styling',
      'Skincare Routine for Dark Skin',
      'Owambe Makeup',
      'Gele and Makeup Combo',
      'Shea Butter Products',
      'Wig Making',
      'Nail Tech Business',
      'Black Soap Making',
      'Bridal Makeup',
      'Skin Care for Teens',
    ],
    types: ['A1', 'A6', 'A11'],
    tags: ['beauty', 'hair', 'skincare', 'makeup', 'natural-hair'],
  },
  design: {
    nouns: ['Designs', 'Creative', 'Graphics', 'Studio', 'Brand Co', 'Pixels'],
    subjects: [
      'Canva Flyer',
      'Church Programme',
      'Logo',
      'Instagram Post',
      'Wedding Invitation',
      'Naija Icon Set',
      'Business Card',
      'Sallah Greeting Card',
      'Brand Identity',
      'Lightroom Preset',
      'Font',
      'Owambe Invitation',
    ],
    types: ['A3', 'A2', 'A6'],
    tags: ['design', 'branding', 'canva', 'templates', 'graphics'],
  },
  art: {
    nouns: ['Art', 'Canvas', 'Illustrations', 'Sketches', 'Gallery'],
    subjects: [
      'Adire Pattern Art',
      'African Portrait Brushes',
      'Colouring Pages for Pikin',
      'Lagos Skyline Illustrations',
      'Procreate Brush',
      'Nsibidi Symbols Art',
      'Wall Art Prints',
      'Kids Activity Sheets',
      'Calligraphy Practice',
      'Afro Character Art',
    ],
    types: ['A3', 'A11', 'A6', 'A5'],
    tags: ['art', 'illustration', 'drawing', 'printables', 'kids'],
  },
  business: {
    nouns: ['Biz', 'Hub', 'Ventures', 'Consult', 'Enterprises', 'Growth'],
    subjects: [
      'POS Business Plan',
      'Side Hustle',
      'Business Plan',
      'Bookkeeping',
      'Inventory',
      'Social Media Calendar',
      'Small Business Budget',
      'Pitch Deck',
      'CAC Registration',
      'Import Business',
      'Okrika Bale Business',
      'Freelancing from Naija',
      'CV for NYSC Corpers',
      'Customer Tracker',
      'Thrift Store Business',
    ],
    types: ['A2', 'A7', 'A1', 'A12', 'I4', 'A6'],
    tags: ['business', 'small-business', 'side-hustle', 'templates', 'finance'],
  },
  fitness: {
    nouns: ['Fit', 'Wellness', 'Strong', 'Active', 'Health'],
    subjects: [
      'Home Workout Plan',
      'Weight Loss Meal Plan',
      '30-Day Fitness Challenge',
      'Yoga for Beginners',
      'Postpartum Fitness',
      'Running for Beginners',
      'Gym Workout',
      'Healthy Nigerian Diet',
      'Ramadan Fitness',
    ],
    types: ['A1', 'A6', 'A11', 'A7'],
    tags: ['fitness', 'workout', 'health', 'wellness', 'diet'],
  },
  photography: {
    nouns: ['Lens', 'Shots', 'Pictures', 'Visuals', 'Frames', 'Photography'],
    subjects: [
      'Afro Tones Lightroom Preset',
      'Lagos Stock Photo',
      'Wedding Photography Preset',
      'Product Photography',
      'Owambe Photo',
      'Drone Footage Lagos',
      'Portrait Retouching',
      'Abuja Stock Video',
      'Food Photography Preset',
      'Naija Street Photo',
    ],
    types: ['A5', 'A3', 'A6'],
    tags: ['photography', 'presets', 'stock', 'video', 'lightroom'],
  },
  books: {
    nouns: ['Books', 'Press', 'Pages', 'Stories', 'Reads', 'Ink'],
    subjects: [
      'Romance Novel',
      'Poetry Collection',
      'Pikin Bedtime Stories',
      'Yoruba Folktales',
      'Igbo Proverbs',
      'Hausa Short Stories',
      'Daily Devotional',
      'Self-Help',
      'Memoir Writing',
      'Pidgin Comedy Skits',
      'Children’s Story Book',
    ],
    types: ['A1', 'A11', 'A10'],
    tags: ['books', 'writing', 'stories', 'fiction', 'reading'],
  },
};

const FORMATS: Record<string, string[]> = {
  A1: ['Ebook', 'Guide', 'Handbook', 'Complete Guide'],
  A2: ['Templates', 'Template Pack', 'Kit'],
  A3: ['Pack', 'Bundle', 'Kit', 'Collection'],
  A4: ['Sample Pack', 'Beat Pack', 'Loops'],
  A5: ['Stock Pack', 'Collection'],
  A6: ['Masterclass', 'Video Course', 'Video Lessons'],
  A7: ['Tracker', 'Spreadsheet', 'Planner'],
  A8: ['Starter Kit', 'Source Code', 'Boilerplate'],
  A9: ['Prompt Pack', 'AI Workflow'],
  A10: ['Study Guide', 'Revision Notes', 'Summary Notes'],
  A11: ['Printables', 'Worksheets', 'Printable Planner'],
  A12: ['Resource Hub', 'Toolkit'],
  I4: ['Notion System', 'Excel System'],
};

const SUFFIXES = ['', '', '', '', ' (2026 Edition)', ' for Beginners', ' Vol. 2', ' Pro', ' Lite'];

/** Naira ranges per type; prices skew low like a real catalogue. */
const PRICE_NAIRA: Record<string, [number, number]> = {
  A1: [500, 5000],
  A2: [1000, 15000],
  A3: [1500, 25000],
  A4: [2000, 30000],
  A5: [1000, 20000],
  A6: [5000, 60000],
  A7: [1000, 10000],
  A8: [5000, 80000],
  A9: [1000, 8000],
  A10: [500, 4000],
  A11: [300, 3000],
  A12: [2000, 20000],
  I4: [3000, 25000],
};

const square = (seed: string) => ({
  small: `https://picsum.photos/seed/nexa-${seed}/96/96`,
  medium: `https://picsum.photos/seed/nexa-${seed}/240/240`,
  large: `https://picsum.photos/seed/nexa-${seed}/480/480`,
});
const wide = (seed: string) => ({
  small: `https://picsum.photos/seed/nexa-${seed}/480/160`,
  medium: `https://picsum.photos/seed/nexa-${seed}/960/320`,
  large: `https://picsum.photos/seed/nexa-${seed}/1500/500`,
});

const iso = (ms: number) => new Date(ms).toISOString();

function storeSlug(name: string, taken: Set<string>) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 26);
  let slug = base.length >= 3 ? base : `${base}store`;
  for (let n = 2; taken.has(slug) || reservedSlugs.includes(slug); n++) slug = `${base}${n}`;
  taken.add(slug);
  return slug;
}

function generateStores(rand: Rand, count: number, now: number, takenSlugs: Set<string>) {
  const slugs = Object.keys(CATEGORY_DATA);
  const stores: StoreRecord[] = [];
  for (let i = 0; i < count; i++) {
    const catSlug = slugs[i % slugs.length]!;
    const data = CATEGORY_DATA[catSlug]!;
    const first = pick(rand, FIRST_NAMES);
    const noun = pick(rand, data.nouns);
    const roll = rand();
    const name =
      roll < 0.45
        ? `${first}’s ${noun}`
        : roll < 0.75
          ? `${pick(rand, CITY_WORDS)} ${noun}`
          : `${first} ${noun}`;
    const [area, city] = pick(rand, PLACES);
    const n = String(i + 1).padStart(3, '0');
    // A few big stores, many small ones.
    const followers = Math.floor(Math.pow(rand(), 3) * 40_000) + Math.floor(rand() * 50);
    const avatar = rand() < 0.9 ? square(`gen-str-${n}`) : null;
    const banner = rand() < 0.7 ? wide(`gen-ban-${n}`) : null;
    stores.push({
      id: `str_g${n}`,
      slug: storeSlug(name, takenSlugs),
      name,
      avatarUrl: avatar?.medium ?? null,
      location: `${area}, ${city}`,
      verified: rand() < 0.15,
      followerCount: followers,
      bio: `${data.subjects[i % data.subjects.length]} and more from ${city}.`,
      coverUrl: banner?.large ?? null,
      productCount: 0,
      createdAt: iso(now - Math.floor(30 + rand() * 700) * DAY),
      category: categories.find((c) => c.slug === catSlug) ?? null,
      avatar,
      banner,
      // About 3% private: their products must never appear in public lists.
      visibility: rand() < 0.03 ? 'private' : 'public',
      ownerId: `usr_g${n}`,
      previousSlug: null,
      slugChangesRemaining: 1,
    });
  }
  return stores;
}

function stateOf(rand: Rand): { state: ProductState; visibility: ProductVisibility } {
  const r = rand();
  if (r < 0.03) return { state: 'live', visibility: 'unlisted' };
  if (r < 0.05) return { state: 'unpublished', visibility: 'public' };
  if (r < 0.07) return { state: 'draft', visibility: 'public' };
  if (r < 0.08) return { state: 'pending_review', visibility: 'public' };
  return { state: 'live', visibility: 'public' };
}

function generateProducts(rand: Rand, count: number, stores: StoreRecord[], now: number) {
  const products: ProductRecord[] = [];
  const recentSales = new Map<string, number>();
  const slugsByStore = new Map<string, Set<string>>();
  // Store weights: some stores have many products.
  const weights = stores.map(() => 0.2 + Math.pow(rand(), 2) * 3);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const cumulative: number[] = [];
  let acc = 0;
  for (const w of weights) cumulative.push((acc += w / totalWeight));
  const pickStore = () => {
    const r = rand();
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid]! < r) lo = mid + 1;
      else hi = mid;
    }
    return stores[lo]!;
  };

  for (let i = 0; i < count; i++) {
    // Every store gets at least one product; the rest are spread by weight.
    const store = i < stores.length ? stores[i]! : pickStore();
    const ownCat = store.category?.slug ?? 'business';
    const catSlug = rand() < 0.8 ? ownCat : pick(rand, Object.keys(CATEGORY_DATA));
    const data = CATEGORY_DATA[catSlug]!;
    const typeCode = pick(rand, data.types);
    const type = findProductType(typeCode)!;
    const mode: ContentMode = pick(rand, type.modes);
    const title = `${pick(rand, data.subjects)} ${pick(rand, FORMATS[typeCode]!)}${pick(rand, SUFFIXES)}`;
    const n = String(i + 1).padStart(4, '0');
    const id = `prd_g${n}`;

    const taken = slugsByStore.get(store.slug) ?? new Set<string>();
    slugsByStore.set(store.slug, taken);
    const base = slugify(title, 54);
    let slug = base;
    for (let k = 2; taken.has(slug); k++) slug = `${base}-${k}`;
    taken.add(slug);

    const [lo, hi] = PRICE_NAIRA[typeCode] ?? [500, 10_000];
    const naira = Math.round((lo + Math.pow(rand(), 2) * (hi - lo)) / 50) * 50;
    const onSale = rand() < 0.15;
    const { state, visibility } = stateOf(rand);
    // Newest first by index, with jitter: about 2 years of history.
    const published = now - Math.floor((i / count) * 700 * DAY + rand() * 2 * DAY);
    const live = state !== 'draft';
    const coverUrl = rand() < 0.97 ? `https://picsum.photos/seed/nexa-gen-${n}/800/600` : null;

    const assets: AssetRecord[] = [];
    let mainAssetId: string | null = null;
    const file = mainFileFor(typeCode, mode);
    if (file) {
      mainAssetId = `ast_g${n}_main`;
      assets.push({
        id: mainAssetId,
        kind: 'main',
        fileName: file.name,
        contentType: file.type,
        sizeBytes: file.size,
        createdAt: iso(published),
        completedAt: iso(published),
        status: 'ready',
        rejectionReason: null,
        pageCount: file.type === 'application/pdf' ? 20 + Math.floor(rand() * 200) : null,
        durationSeconds: mode === 'STREAM_ONLY' ? 600 + Math.floor(rand() * 7200) : null,
        storageUri: `mock://storage/${id}/${file.name}`,
      });
    }
    let coverAssetId: string | null = null;
    if (coverUrl) {
      coverAssetId = `ast_g${n}_cover`;
      assets.push({
        id: coverAssetId,
        kind: 'cover',
        fileName: 'cover.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 180_000,
        createdAt: iso(published),
        completedAt: iso(published),
        status: 'ready',
        rejectionReason: null,
        pageCount: null,
        durationSeconds: null,
        storageUri: coverUrl,
      });
    }

    // Long tail of sales: most products sell a little, a few sell a lot.
    const salesCount = Math.floor(Math.pow(rand(), 4) * 900);
    const recent = Math.floor(salesCount * Math.pow(rand(), 3) * 0.3);
    if (recent > 0) recentSales.set(id, recent);

    const subject = title.replace(/ (Ebook|Guide|Pack|Kit).*$/, '');
    products.push({
      id,
      slug,
      storeSlug: store.slug,
      typeCode,
      contentMode: mode,
      state,
      visibility,
      title,
      description: `${title}. Made in ${store.location?.split(', ')[1] ?? 'Nigeria'} by ${store.name}: ${subject.toLowerCase()}, ready to use.`,
      categorySlug: catSlug,
      tags: [pick(rand, data.tags), pick(rand, data.tags)].filter(
        (t, k, all) => all.indexOf(t) === k,
      ),
      price: { amountKobo: Math.max(100, naira) * 100, currency: 'NGN' },
      compareAtPrice: onSale
        ? {
            amountKobo: Math.round((naira * (1.2 + rand() * 0.6)) / 50) * 50 * 100,
            currency: 'NGN',
          }
        : null,
      featured: false,
      coverUrl,
      coverAssetId,
      mainAssetId,
      previewAssetId: null,
      previousMainAssetId: null,
      linkUrl: mode === 'LINK' ? `https://www.notion.so/mock-${slug}` : null,
      previewPages: type.preview === 'pages' && mode !== 'LINK' ? 3 : 0,
      previewClipUrl: null,
      rightsDeclaredAt: type.rightsRequired && live ? iso(published) : null,
      salesCount,
      assets,
      publishedAt: live ? iso(published) : null,
      createdAt: iso(published - DAY),
      updatedAt: iso(published + HOUR),
    });
  }
  return { products, recentSales };
}

const cache = new Map<string, Catalogue>();

/**
 * The generated catalogue (memoised per options). Records are frozen: the mocks copy one before
 * changing it. `takenSlugs` keeps generated store slugs clear of the fixtures' slugs.
 */
export function generateCatalogue(
  options: CatalogueOptions = {},
  takenSlugs: readonly string[] = [],
): Catalogue {
  const products = options.products ?? DEFAULT_CATALOGUE_PRODUCTS;
  const storeCount = Math.max(
    1,
    Math.min(options.stores ?? DEFAULT_CATALOGUE_STORES, Math.max(1, products)),
  );
  const seed = options.seed ?? 20261129;
  const now = Math.floor((options.now ?? Date.now()) / HOUR) * HOUR;
  const key = `${products}:${storeCount}:${seed}:${now}:${takenSlugs.join(',')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (products <= 0) {
    const empty = { stores: [], products: [], recentSales: new Map<string, number>() };
    cache.set(key, empty);
    return empty;
  }
  const rand = seededRandom(seed);
  const stores = generateStores(rand, storeCount, now, new Set(takenSlugs));
  const generated = generateProducts(rand, products, stores, now);
  for (const s of stores) Object.freeze(s);
  for (const p of generated.products) Object.freeze(p);
  const catalogue = { stores, ...generated };
  cache.set(key, catalogue);
  return catalogue;
}
