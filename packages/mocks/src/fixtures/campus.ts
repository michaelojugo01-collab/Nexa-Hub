import type { DeliveryOption, Me, ProductState, ServiceFormat } from '@nexa/api-contract';

import type { PhysicalRecord } from '../products/physical';
import type { ServiceRecord } from '../services/listing';
import type { AssetRecord, ProductRecord } from './products';

/**
 * R7 fixtures (proposed, `studentMarketplace`): student sellers on several campuses and their
 * listings. Hidden from buyers while the flag is off (the products and search mocks check
 * `CAMPUS_FIXTURE_STORES`). Dates are fixed like the other product fixtures.
 *
 * Students (verification lives in the campus mock, `campus/server.ts`):
 * - Temi (UNILAG, verified by school email, adult): sign-in account `0808 111 0000`.
 * - Dayo (YABATECH, verified by ID, UNDER 18): sign-in account `0809 999 0000`.
 * - Ifeoma (UNILAG, verified), Musa (LASU, verified), Bimpe (UI, verified).
 * - Seun (OAU, ID pending), Nnamdi (UNN, rejected), Kolawole (UNIBEN, expired): no badge.
 */

export const meTemi: Me = {
  id: 'usr_temi',
  username: 'temi',
  displayName: 'Temi Adebayo',
  avatarUrl: 'https://picsum.photos/seed/nexa-temi/240/240',
  bio: '300-level Economics at UNILAG. Notes, books and tutoring.',
  phone: '+2348081110000',
  email: 'temi@example.com',
  emailVerified: true,
  interests: ['education', 'books'],
  roles: ['buyer', 'seller'],
  store: {
    id: 'str_temi',
    slug: 'temistudyhub',
    name: 'Temi’s Study Hub',
    avatarUrl: 'https://picsum.photos/seed/nexa-temi/240/240',
    location: 'Akoka, Lagos',
    verified: false,
    followerCount: 214,
  },
  createdAt: '2026-11-02T09:00:00Z',
};

export const meDayo: Me = {
  id: 'usr_dayo',
  username: 'dayo',
  displayName: 'Dayo Martins',
  avatarUrl: 'https://picsum.photos/seed/nexa-dayo/240/240',
  bio: 'ND1 at Yaba Tech. Thrift finds and typing.',
  phone: '+2348099990000',
  email: null,
  emailVerified: false,
  interests: ['fashion'],
  roles: ['buyer', 'seller'],
  store: {
    id: 'str_dayo',
    slug: 'dayosthrift',
    name: 'Dayo’s Thrift',
    avatarUrl: 'https://picsum.photos/seed/nexa-dayo/240/240',
    location: 'Yaba, Lagos',
    verified: false,
    followerCount: 58,
  },
  createdAt: '2026-11-15T09:00:00Z',
};

/** The campus each student store belongs to (the campus mock owns verification). */
export const CAMPUS_FIXTURE_STORES: Record<string, { ownerId: string; campusId: string }> = {
  temistudyhub: { ownerId: 'usr_temi', campusId: 'cmp_unilag' },
  ifyscvlab: { ownerId: 'usr_ifeoma', campusId: 'cmp_unilag' },
  dayosthrift: { ownerId: 'usr_dayo', campusId: 'cmp_yabatech' },
  musagadgets: { ownerId: 'usr_musa', campusId: 'cmp_lasu' },
  bimpestitches: { ownerId: 'usr_bimpe', campusId: 'cmp_ui' },
  seunnotes: { ownerId: 'usr_seun', campusId: 'cmp_oau' },
  nnamdierrands: { ownerId: 'usr_nnamdi', campusId: 'cmp_unn' },
  kolabooks: { ownerId: 'usr_kolawole', campusId: 'cmp_uniben' },
};

export type StudentFixture = {
  userId: string;
  campusId: string;
  status: 'verified' | 'pending' | 'rejected' | 'expired';
  method: 'email' | 'id_upload';
  adult: boolean;
  email: string | null;
  name: string;
  username: string;
  /** Days ago the check was submitted (verified ones were decided the same day). */
  agoDays: number;
  rejection?: string;
};

export const STUDENT_FIXTURES: StudentFixture[] = [
  {
    userId: 'usr_temi',
    campusId: 'cmp_unilag',
    status: 'verified',
    method: 'email',
    adult: true,
    email: 'temi.adebayo@live.unilag.edu.ng',
    name: 'Temi Adebayo',
    username: 'temi',
    agoDays: 40,
  },
  {
    userId: 'usr_ifeoma',
    campusId: 'cmp_unilag',
    status: 'verified',
    method: 'email',
    adult: true,
    email: 'ifeoma.eze@live.unilag.edu.ng',
    name: 'Ifeoma Eze',
    username: 'ifeoma',
    agoDays: 90,
  },
  {
    userId: 'usr_dayo',
    campusId: 'cmp_yabatech',
    status: 'verified',
    method: 'id_upload',
    adult: false,
    email: null,
    name: 'Dayo Martins',
    username: 'dayo',
    agoDays: 20,
  },
  {
    userId: 'usr_musa',
    campusId: 'cmp_lasu',
    status: 'verified',
    method: 'email',
    adult: true,
    email: 'musa.bello@st.lasu.edu.ng',
    name: 'Musa Bello',
    username: 'musa',
    agoDays: 60,
  },
  {
    userId: 'usr_bimpe',
    campusId: 'cmp_ui',
    status: 'verified',
    method: 'email',
    adult: true,
    email: 'bimpe.ola@stu.ui.edu.ng',
    name: 'Bimpe Ola',
    username: 'bimpe',
    agoDays: 30,
  },
  {
    userId: 'usr_seun',
    campusId: 'cmp_oau',
    status: 'pending',
    method: 'id_upload',
    adult: true,
    email: null,
    name: 'Seun Ajayi',
    username: 'seun',
    agoDays: 1,
  },
  {
    userId: 'usr_nnamdi',
    campusId: 'cmp_unn',
    status: 'rejected',
    method: 'id_upload',
    adult: true,
    email: null,
    name: 'Nnamdi Obi',
    username: 'nnamdi',
    agoDays: 5,
    rejection: 'The photo is too blurry to read. Upload a clearer photo of the front of your ID.',
  },
  {
    userId: 'usr_kolawole',
    campusId: 'cmp_uniben',
    status: 'expired',
    method: 'email',
    adult: true,
    email: 'kolawole.ade@uniben.edu',
    name: 'Kolawole Ade',
    username: 'kolawole',
    agoDays: 400,
  },
];

/** Student stores as store seeds (stores.ts adds them to the store fixtures). */
export const CAMPUS_STORE_SEEDS = [
  {
    id: 'str_temi',
    slug: 'temistudyhub',
    name: 'Temi’s Study Hub',
    ownerId: 'usr_temi',
    location: 'Akoka, Lagos',
    followerCount: 214,
    bio: 'Economics notes, past questions explained, textbooks and tutoring at UNILAG.',
    category: 'education',
    avatar: 'temi',
    createdAt: '2026-11-02T09:00:00Z',
  },
  {
    id: 'str_ifeoma',
    slug: 'ifyscvlab',
    name: 'Ify’s CV Lab',
    ownerId: 'usr_ifeoma',
    location: 'Akoka, Lagos',
    followerCount: 340,
    bio: 'CVs and cover letters that get interviews. CV templates too.',
    category: 'business',
    avatar: 'ifeoma',
    createdAt: '2026-10-20T09:00:00Z',
  },
  {
    id: 'str_dayo',
    slug: 'dayosthrift',
    name: 'Dayo’s Thrift',
    ownerId: 'usr_dayo',
    location: 'Yaba, Lagos',
    followerCount: 58,
    bio: 'Thrift finds and typing at Yaba Tech.',
    category: 'fashion',
    avatar: 'dayo',
    createdAt: '2026-11-15T09:00:00Z',
  },
  {
    id: 'str_musa',
    slug: 'musagadgets',
    name: 'Musa Gadgets',
    ownerId: 'usr_musa',
    location: 'Ojo, Lagos',
    followerCount: 122,
    bio: 'Used phones, chargers and calculators. Convocation shoots too.',
    category: 'tech',
    avatar: 'musa',
    createdAt: '2026-10-28T09:00:00Z',
  },
  {
    id: 'str_bimpe',
    slug: 'bimpestitches',
    name: 'Bimpe Stitches',
    ownerId: 'usr_bimpe',
    location: 'Ibadan, Oyo',
    followerCount: 96,
    bio: 'Tailoring and hair at UI.',
    category: 'fashion',
    avatar: 'bimpe',
    createdAt: '2026-11-05T09:00:00Z',
  },
  {
    id: 'str_seun',
    slug: 'seunnotes',
    name: 'Seun’s Notes',
    ownerId: 'usr_seun',
    location: 'Ile-Ife, Osun',
    followerCount: 31,
    bio: 'Law notes from OAU.',
    category: 'education',
    avatar: 'seun',
    createdAt: '2026-12-10T09:00:00Z',
  },
  {
    id: 'str_nnamdi',
    slug: 'nnamdierrands',
    name: 'Nnamdi Errands',
    ownerId: 'usr_nnamdi',
    location: 'Nsukka, Enugu',
    followerCount: 12,
    bio: 'Errands around UNN.',
    category: 'business',
    avatar: 'nnamdi',
    createdAt: '2026-12-12T09:00:00Z',
  },
  {
    id: 'str_kolawole',
    slug: 'kolabooks',
    name: 'Kolawole Books',
    ownerId: 'usr_kolawole',
    location: 'Benin City, Edo',
    followerCount: 44,
    bio: 'Used textbooks at UNIBEN.',
    category: 'books',
    avatar: 'kola',
    createdAt: '2025-11-01T09:00:00Z',
  },
] as const;

const DAY = 86_400_000;
const NEWEST = Date.parse('2026-12-18T09:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const ngn = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });

export const UNILAG_HOSTELS = [
  'Jaja Hall',
  'Moremi Hall',
  'Mariere Hall',
  'Eni Njoku Hall',
  'Fagunwa Hall',
];

const pickup = (ids: string[]): DeliveryOption => ({
  kind: 'campus_pickup',
  areas: [],
  fee: null,
  etaDays: null,
  note: null,
  pickupPointIds: ids,
});
const hostels = (campusId: string, names: string[], feeNaira: number): DeliveryOption => ({
  kind: 'hostel_delivery',
  areas: [],
  fee: ngn(feeNaira),
  etaDays: { min: 0, max: 1 },
  note: null,
  hostels: { campusId, hostels: names, fee: ngn(feeNaira) },
});

type Kind = 'digital' | 'physical' | 'service';

type CampusSeed = {
  id: string;
  store: keyof typeof CAMPUS_FIXTURE_STORES;
  kind: Kind;
  title: string;
  description: string;
  category: string;
  price: number;
  age: number;
  sales?: number;
  state?: ProductState;
  delivery?: DeliveryOption[];
  stock?: number;
  service?: {
    format: ServiceFormat;
    /** in_person: where the seller meets buyers. */
    area?: string;
    meetingNote?: string;
    packages: [name: string, naira: number, includes: string[], days: number, revisions?: number][];
    asks?: string[];
  };
  review?: ProductRecord['review'];
};

const SEEDS: CampusSeed[] = [
  // UNILAG: Temi (verified)
  {
    id: 'prd_c01',
    store: 'temistudyhub',
    kind: 'digital',
    title: 'ECO 201 notes: microeconomics, simplified',
    description:
      'My own typed notes for ECO 201 with worked examples and a one-page formula sheet.',
    category: 'education',
    price: 1500,
    age: 2,
    sales: 64,
  },
  {
    id: 'prd_c02',
    store: 'temistudyhub',
    kind: 'physical',
    title: 'Used Lipsey economics textbook',
    description: 'Positive Economics, 13th edition. A few highlights, all pages there.',
    category: 'books',
    price: 6000,
    age: 4,
    stock: 1,
    delivery: [
      pickup(['pp_unilag_main_gate', 'pp_unilag_library']),
      hostels('cmp_unilag', UNILAG_HOSTELS, 500),
    ],
  },
  {
    id: 'prd_c03',
    store: 'temistudyhub',
    kind: 'service',
    title: 'Economics tutoring (100 and 200 level)',
    description:
      'One-to-one or small group lessons before tests and exams. I explain it until it clicks.',
    category: 'campus-tutoring',
    price: 3000,
    age: 3,
    service: {
      format: 'in_person',
      area: 'UNILAG main library',
      asks: ['Which topic, and when is your test?'],
      packages: [
        ['One lesson', 3000, ['One hour, one topic', 'Practice questions'], 1],
        [
          'Exam prep',
          10000,
          ['Four one-hour lessons', 'Past questions explained', 'We agree times in the order'],
          7,
        ],
      ],
    },
  },
  // UNILAG: Ifeoma (verified)
  {
    id: 'prd_c04',
    store: 'ifyscvlab',
    kind: 'service',
    title: 'CV and cover letter for internships',
    description: 'A clean, one-page CV and a cover letter written for the role you want.',
    category: 'campus-cv-writing',
    price: 5000,
    age: 6,
    service: {
      format: 'files',
      asks: ['Which role or company is it for?'],
      packages: [
        ['Basic', 5000, ['One-page CV'], 2, 1],
        ['Standard', 8000, ['CV and cover letter'], 3, 2],
        ['Premium', 12000, ['CV, cover letter and LinkedIn profile'], 5, 5],
      ],
    },
  },
  {
    id: 'prd_c05',
    store: 'ifyscvlab',
    kind: 'digital',
    title: 'Graduate CV templates (Word and Google Docs)',
    description: 'Five CV templates made for Nigerian graduates, with a guide for each section.',
    category: 'business',
    price: 2500,
    age: 8,
    sales: 120,
  },
  // YABATECH: Dayo (verified, under 18)
  {
    id: 'prd_c06',
    store: 'dayosthrift',
    kind: 'physical',
    title: 'Thrift denim jacket (size M)',
    description: 'Washed and ironed. Light blue, no stains.',
    category: 'thrift',
    price: 7500,
    age: 1,
    stock: 1,
    delivery: [pickup(['pp_yabatech_gate'])],
  },
  {
    id: 'prd_c07',
    store: 'dayosthrift',
    kind: 'service',
    title: 'Typing and printing for assignments',
    description:
      'I type and format your handwritten work, print and bind it. You write it; I type it.',
    category: 'campus-typing-printing',
    price: 1000,
    age: 2,
    service: {
      format: 'in_person',
      area: 'YABATECH, Yaba',
      packages: [
        ['Up to 10 pages', 1000, ['Typing and formatting', 'Printed copy'], 1],
        ['Up to 30 pages', 2500, ['Typing and formatting', 'Printed and spiral bound'], 2],
      ],
    },
  },
  // LASU: Musa (verified, same city as UNILAG)
  {
    id: 'prd_c08',
    store: 'musagadgets',
    kind: 'physical',
    title: 'Casio fx-991ES scientific calculator',
    description: 'Works perfectly, new battery.',
    category: 'electronics-accessories',
    price: 9000,
    age: 3,
    stock: 2,
    delivery: [pickup(['pp_lasu_main_gate'])],
  },
  {
    id: 'prd_c09',
    store: 'musagadgets',
    kind: 'service',
    title: 'Convocation and portrait photography',
    description: 'Edited photos delivered in a week. Lagos campuses.',
    category: 'campus-photography',
    price: 15000,
    age: 5,
    service: {
      format: 'in_person',
      area: 'LASU, Ojo',
      packages: [
        ['Mini shoot', 15000, ['30 minutes', '10 edited photos'], 7],
        ['Full shoot', 30000, ['Two hours', '40 edited photos', 'Two outfits'], 7],
      ],
    },
  },
  // UI: Bimpe (verified, another city)
  {
    id: 'prd_c10',
    store: 'bimpestitches',
    kind: 'service',
    title: 'Alterations and fittings',
    description: 'Trousers, gowns and shirts adjusted to fit.',
    category: 'campus-tailoring',
    price: 1500,
    age: 4,
    service: {
      format: 'in_person',
      area: 'UI, Ibadan',
      packages: [['One item', 1500, ['Hem, waist or sleeves'], 2]],
    },
  },
  {
    id: 'prd_c11',
    store: 'bimpestitches',
    kind: 'service',
    title: 'Knotless braids',
    description: 'Neat knotless braids in your hostel common room or mine.',
    category: 'campus-hair',
    price: 8000,
    age: 6,
    service: {
      format: 'in_person',
      area: 'UI, Ibadan',
      packages: [
        ['Medium length', 8000, ['Medium knotless braids', 'Extensions not included'], 1],
        ['Long length', 12000, ['Long knotless braids', 'Extensions not included'], 1],
      ],
    },
  },
  {
    id: 'prd_c12',
    store: 'bimpestitches',
    kind: 'digital',
    title: 'Sewing basics for beginners (video guide)',
    description: 'Thread a machine, sew straight lines and fix a hem.',
    category: 'fashion',
    price: 2000,
    age: 9,
    sales: 18,
  },
  // UNN: Nnamdi (rejected: no badge)
  {
    id: 'prd_c13',
    store: 'nnamdierrands',
    kind: 'service',
    title: 'Campus errands and deliveries',
    description: 'I pick up and drop things around UNN: food, prints, parcels.',
    category: 'campus-errands',
    price: 500,
    age: 2,
    service: {
      format: 'in_person',
      area: 'UNN, Nsukka',
      packages: [['One errand', 500, ['Within campus', 'Same day'], 1]],
    },
  },
  // OAU: Seun (pending: no badge)
  {
    id: 'prd_c14',
    store: 'seunnotes',
    kind: 'digital',
    title: 'LAW 101 notes: legal method',
    description: 'Summaries of the key cases with my own notes.',
    category: 'education',
    price: 2000,
    age: 3,
    sales: 9,
  },
  // UNIBEN: Kola (expired: no badge)
  {
    id: 'prd_c15',
    store: 'kolabooks',
    kind: 'digital',
    title: 'GST 111 summary notes',
    description: 'Use of English summary notes for first-year students.',
    category: 'education',
    price: 800,
    age: 30,
    sales: 41,
  },
  // Academic integrity: blocked and flagged listings (moderation queue).
  {
    id: 'prd_c16',
    store: 'seunnotes',
    kind: 'service',
    title: 'Final year project writing, chapter one to five',
    description: 'Send your topic and I write the whole project.',
    category: 'campus-tutoring',
    price: 50000,
    age: 1,
    state: 'draft',
    service: {
      format: 'files',
      packages: [['Full project', 50000, ['Chapters one to five'], 21]],
    },
    review: {
      status: 'not_approved',
      note: 'We don’t allow writing assignments or projects for others.',
      decidedAt: null,
    },
  },
  {
    id: 'prd_c17',
    store: 'nnamdierrands',
    kind: 'digital',
    title: 'WAEC expo 2027 questions and answers',
    description: 'Get the questions before the exam.',
    category: 'education',
    price: 3000,
    age: 1,
    state: 'draft',
    review: {
      status: 'not_approved',
      note: 'We don’t allow selling exam questions or answers.',
      decidedAt: null,
    },
  },
  {
    id: 'prd_c18',
    store: 'kolabooks',
    kind: 'service',
    title: 'Assignment help for GST courses',
    description: 'I help you understand the questions and check your answers.',
    category: 'campus-tutoring',
    price: 1500,
    age: 1,
    state: 'pending_review',
    service: {
      format: 'files',
      packages: [['One assignment', 1500, ['Explain the questions', 'Check your answers'], 1]],
    },
    review: { status: 'in_review', note: null, decidedAt: null },
  },
];

function photo(id: string, n: number, created: number): AssetRecord {
  return {
    id: `ast_${id}_photo1`,
    kind: 'photo',
    fileName: 'photo-1.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 420_000,
    createdAt: iso(created),
    completedAt: iso(created),
    status: 'ready',
    rejectionReason: null,
    pageCount: null,
    durationSeconds: null,
    storageUri: `https://picsum.photos/seed/nexa-campus-${n}/800/600`,
  };
}

function toRecord(seed: CampusSeed, i: number): ProductRecord {
  const created = NEWEST - seed.age * DAY;
  const n = i + 1;
  const state = seed.state ?? 'live';
  const live = state !== 'draft';
  const cover = `https://picsum.photos/seed/nexa-campus-${n}/800/600`;
  const assets: AssetRecord[] = [];
  let physical: PhysicalRecord | null = null;
  let mainAssetId: string | null = null;
  if (seed.kind === 'physical') {
    assets.push(photo(seed.id, n, created));
    physical = {
      photoIds: [assets[0]!.id],
      stock: seed.stock ?? 1,
      lowStockThreshold: 1,
      sizeClass: 'small',
      delivery: { useStoreDefaults: false, options: seed.delivery ?? [] },
      options: [],
      variants: [],
      version: 1,
      movements: [],
    };
  } else {
    assets.push({
      id: `ast_${seed.id}_cover`,
      kind: 'cover',
      fileName: 'cover.jpg',
      contentType: 'image/jpeg',
      sizeBytes: 180_000,
      createdAt: iso(created),
      completedAt: iso(created),
      status: 'ready',
      rejectionReason: null,
      pageCount: null,
      durationSeconds: null,
      storageUri: cover,
    });
    if (seed.kind === 'digital') {
      mainAssetId = `ast_${seed.id}_main`;
      assets.push({
        id: mainAssetId,
        kind: 'main',
        fileName: 'notes.pdf',
        contentType: 'application/pdf',
        sizeBytes: 3 * 1024 * 1024,
        createdAt: iso(created),
        completedAt: iso(created),
        status: 'ready',
        rejectionReason: null,
        pageCount: 24,
        durationSeconds: null,
        storageUri: `mock://storage/${seed.id}/notes.pdf`,
      });
    }
  }
  // R9's shape: the same listing, editor and page as every other service.
  const service: ServiceRecord | null = seed.service
    ? {
        format: seed.service.format,
        packages: seed.service.packages.map(([name, naira, includes, days, revisions], k) => ({
          id: `pkg_${seed.id}_${k + 1}`,
          name,
          priceKobo: naira * 100,
          includes,
          deliveryDays: days,
          revisions: revisions ?? 0,
          retainer: false,
        })),
        requirements: (seed.service.asks ?? []).map((prompt, k) => ({
          id: `rq_${seed.id}_${k + 1}`,
          kind: 'short_text',
          prompt,
          required: true,
          options: [],
          multiple: false,
        })),
        meetingNote: seed.service.meetingNote ?? null,
        area: seed.service.area ?? null,
        galleryAssetIds: [assets[0]!.id],
      }
    : null;
  return {
    id: seed.id,
    slug: seed.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60),
    storeSlug: seed.store,
    typeCode: seed.kind === 'physical' ? 'H1' : seed.kind === 'service' ? 'E9' : 'A1',
    contentMode:
      seed.kind === 'physical'
        ? 'PHYSICAL'
        : seed.kind === 'service'
          ? 'SERVICE'
          : 'DOWNLOAD_LIMITED',
    state,
    visibility: 'public',
    title: seed.title,
    description: seed.description,
    categorySlug: seed.category,
    tags: [],
    price: ngn(seed.price),
    compareAtPrice: null,
    featured: false,
    coverUrl: physical ? assets[0]!.storageUri : cover,
    coverAssetId: assets[0]!.id,
    mainAssetId,
    previewAssetId: null,
    previousMainAssetId: null,
    linkUrl: null,
    previewPages: seed.kind === 'digital' ? 3 : 0,
    previewClipUrl: null,
    rightsDeclaredAt: seed.kind === 'digital' && live ? iso(created) : null,
    salesCount: seed.sales ?? 0,
    assets,
    publishedAt: state === 'live' || state === 'pending_review' ? iso(created) : null,
    createdAt: iso(created - DAY),
    updatedAt: iso(created),
    physical,
    ...(service ? { service } : {}),
    originalWorkAcceptedAt: iso(created - DAY / 2),
    ...(seed.review ? { review: seed.review } : {}),
    ...(state === 'draft' && seed.review?.status === 'not_approved'
      ? {
          academicBlock: CAMPUS_MODERATION_FIXTURES_BLOCKED[seed.id] ?? [],
        }
      : {}),
  };
}

const CAMPUS_MODERATION_FIXTURES_BLOCKED: Record<string, string[]> = {
  prd_c16: ['project writing'],
  prd_c17: ['waec expo'],
};

/** Fresh copies each call (ids `prd_c01`…). */
export function campusRecordsFresh(): ProductRecord[] {
  return SEEDS.map(toRecord);
}

/** The blocked and flagged fixtures (for the moderation queue seed). */
export const CAMPUS_MODERATION_FIXTURES: {
  productId: string;
  source: 'academic_block' | 'academic_flag';
  matched: string[];
}[] = [
  { productId: 'prd_c16', source: 'academic_block', matched: ['project writing'] },
  { productId: 'prd_c17', source: 'academic_block', matched: ['waec expo'] },
  { productId: 'prd_c18', source: 'academic_flag', matched: ['assignment help'] },
];
