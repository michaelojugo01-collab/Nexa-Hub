import type { RequirementQuestion } from '@nexa/api-contract';

import type { ServicePackageRecord, ServiceRecord } from '../services/listing';
import type { AssetRecord, ProductRecord } from './products';

/**
 * R9 (proposed, `services`): Adaeze Prints offers a few services, one per format. Hidden from
 * buyers (and the seller's own lists) unless the flag is on. Orders are made by
 * `seedServiceOrders` through the real flow.
 */

const DAY = 86_400_000;
const NEWEST = Date.parse('2026-11-27T09:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

type Seed = {
  n: string;
  type: 'S1' | 'S2';
  title: string;
  description: string;
  category: string;
  format: ServiceRecord['format'];
  meetingNote?: string;
  area?: string;
  packages: (Omit<ServicePackageRecord, 'id' | 'retainer'> & { retainer?: boolean })[];
  requirements: Omit<RequirementQuestion, 'id'>[];
  images: number;
  age: number;
  sales: number;
};

const seeds: Seed[] = [
  {
    n: '01',
    type: 'S1',
    title: 'Custom logo design',
    description:
      'A clean logo for your business or page, with files for print and social media. Tell me your name, style and colours and I’ll do the rest.',
    category: 'design-services',
    format: 'files',
    packages: [
      {
        name: 'Basic',
        priceKobo: 1_500_000,
        deliveryDays: 3,
        revisions: 1,
        includes: ['1 logo idea', 'PNG and JPG files'],
      },
      {
        name: 'Standard',
        priceKobo: 3_000_000,
        deliveryDays: 5,
        revisions: 2,
        includes: ['2 logo ideas', 'PNG, JPG and PDF files', 'Social media sizes'],
      },
      {
        name: 'Premium',
        priceKobo: 6_000_000,
        deliveryDays: 7,
        revisions: 3,
        includes: [
          '3 logo ideas',
          'All file types, including SVG',
          'Social media sizes',
          'Simple brand colour guide',
        ],
      },
    ],
    requirements: [
      {
        kind: 'short_text',
        prompt: 'Business or page name',
        required: true,
        options: [],
        multiple: false,
      },
      {
        kind: 'long_text',
        prompt: 'What does your business do, and what style do you like?',
        required: true,
        options: [],
        multiple: false,
      },
      {
        kind: 'choice',
        prompt: 'Colours you like',
        required: false,
        options: ['Black and white', 'Bright', 'Earth tones', 'Pastel', 'Surprise me'],
        multiple: true,
      },
      {
        kind: 'file',
        prompt: 'Logos or pictures you like',
        required: false,
        options: [],
        multiple: false,
      },
    ],
    images: 3,
    age: 40,
    sales: 6,
  },
  {
    n: '02',
    type: 'S1',
    title: 'CV and cover letter rewrite',
    description:
      'I rewrite your CV and cover letter for the job you want, in a clear format recruiters read quickly.',
    category: 'writing-services',
    format: 'files',
    packages: [
      {
        name: 'CV only',
        priceKobo: 800_000,
        deliveryDays: 2,
        revisions: 1,
        includes: ['CV rewrite', 'Word and PDF files'],
      },
      {
        name: 'CV and cover letter',
        priceKobo: 1_500_000,
        deliveryDays: 3,
        revisions: 2,
        includes: ['CV rewrite', 'Cover letter for one role', 'Word and PDF files'],
      },
    ],
    requirements: [
      { kind: 'file', prompt: 'Your current CV', required: true, options: [], multiple: false },
      {
        kind: 'short_text',
        prompt: 'The role you’re applying for',
        required: true,
        options: [],
        multiple: false,
      },
    ],
    images: 1,
    age: 25,
    sales: 3,
  },
  {
    n: '03',
    type: 'S2',
    title: 'One-hour business coaching call',
    description:
      'A focused hour on your small business: pricing, getting customers, or selling online. You leave with three next steps.',
    category: 'coaching-services',
    format: 'live_online',
    meetingNote: 'We agree a time in the order notes. I send a Google Meet link.',
    packages: [
      {
        name: 'One call',
        priceKobo: 2_000_000,
        deliveryDays: 5,
        revisions: 0,
        includes: ['60-minute video call', 'Written summary with next steps'],
      },
      {
        name: 'Monthly coaching',
        priceKobo: 5_000_000,
        deliveryDays: 14,
        revisions: 0,
        includes: ['Two 60-minute calls each month', 'A written plan for the month'],
        retainer: true,
      },
    ],
    requirements: [],
    images: 1,
    age: 12,
    sales: 1,
  },
  {
    n: '04',
    type: 'S1',
    title: 'Braids on campus',
    description: 'Knotless braids, cornrows and twists. I come to your hostel or you come to mine.',
    category: 'campus-beauty',
    format: 'in_person',
    area: 'UNILAG, Akoka',
    packages: [
      {
        name: 'Cornrows',
        priceKobo: 700_000,
        deliveryDays: 2,
        revisions: 0,
        includes: ['Hair not included', 'About 2 hours'],
      },
      {
        name: 'Knotless braids',
        priceKobo: 1_800_000,
        deliveryDays: 3,
        revisions: 0,
        includes: ['Hair not included', 'About 5 hours'],
      },
    ],
    requirements: [
      {
        kind: 'choice',
        prompt: 'Length',
        required: true,
        options: ['Shoulder', 'Mid-back', 'Waist'],
        multiple: false,
      },
      {
        kind: 'short_text',
        prompt: 'Your hostel and a good time',
        required: true,
        options: [],
        multiple: false,
      },
    ],
    images: 2,
    age: 6,
    sales: 0,
  },
];

function toRecord(seed: Seed): ProductRecord {
  const id = `prd_s${seed.n}`;
  const created = NEWEST - seed.age * DAY;
  const images: AssetRecord[] = Array.from({ length: seed.images }, (_, i) => ({
    id: `ast_s${seed.n}_img${i + 1}`,
    kind: 'cover',
    fileName: `image-${i + 1}.jpg`,
    contentType: 'image/jpeg',
    sizeBytes: 380_000,
    createdAt: iso(created),
    completedAt: iso(created),
    status: 'ready',
    rejectionReason: null,
    pageCount: null,
    durationSeconds: null,
    storageUri: `https://picsum.photos/seed/nexa-svc-${seed.n}-${i + 1}/800/600`,
  }));
  const packages: ServicePackageRecord[] = seed.packages.map((p, i) => ({
    ...p,
    id: `pkg_s${seed.n}_${i + 1}`,
    retainer: p.retainer ?? false,
  }));
  const service: ServiceRecord = {
    format: seed.format,
    packages,
    requirements: seed.requirements.map((q, i) => ({ ...q, id: `rq_s${seed.n}_${i + 1}` })),
    meetingNote: seed.meetingNote ?? null,
    area: seed.area ?? null,
    galleryAssetIds: images.map((a) => a.id),
  };
  return {
    id,
    slug: seed.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
    storeSlug: 'adaezeprints',
    typeCode: seed.type,
    contentMode: 'SERVICE',
    state: 'live',
    visibility: 'public',
    title: seed.title,
    description: seed.description,
    categorySlug: seed.category,
    tags: [],
    price: {
      amountKobo: Math.min(...packages.filter((p) => !p.retainer).map((p) => p.priceKobo)),
      currency: 'NGN',
    },
    compareAtPrice: null,
    featured: false,
    coverUrl: images[0]!.storageUri,
    coverAssetId: images[0]!.id,
    mainAssetId: null,
    previewAssetId: null,
    previousMainAssetId: null,
    linkUrl: null,
    previewPages: 0,
    previewClipUrl: null,
    rightsDeclaredAt: null,
    salesCount: seed.sales,
    assets: images,
    publishedAt: iso(created),
    createdAt: iso(created - DAY),
    updatedAt: iso(created),
    service,
  };
}

/** Fresh copies each call. */
export function serviceRecordsFresh(): ProductRecord[] {
  return seeds.map(toRecord);
}
