import type {
  ImportField,
  ImportFieldDef,
  ImportKind,
  ImportSource,
  ImportSourceId,
} from '@nexa/api-contract';

import { categories, productTypes } from '../fixtures';

/**
 * R2: which Nexa field each column fills. The source picker only chooses a preset of header
 * words to try first; detection by header words (synonyms) always runs after it. The Selar,
 * Gumroad and Patreon presets are UNCONFIRMED until the owner gives real export files.
 */

export const PRODUCT_FIELDS: ImportFieldDef[] = [
  { field: 'title', label: 'Title', required: true, help: 'The product’s name.' },
  { field: 'price', label: 'Price', required: false, help: 'As written: ₦5,000, 5000 or $12.99.' },
  {
    field: 'currency',
    label: 'Currency',
    required: false,
    help: 'Only if the price is in another column.',
  },
  { field: 'description', label: 'Description', required: false, help: null },
  { field: 'category', label: 'Category', required: false, help: null },
  { field: 'type', label: 'Product type', required: false, help: 'Ebook, template, course…' },
  {
    field: 'cover_image_url',
    label: 'Cover image link',
    required: false,
    help: 'A public https link to an image.',
  },
  { field: 'tags', label: 'Tags', required: false, help: 'Separated by commas. Up to 5.' },
];

export const CUSTOMER_FIELDS: ImportFieldDef[] = [
  { field: 'email', label: 'Email', required: true, help: null },
  { field: 'name', label: 'Name', required: false, help: null },
  { field: 'phone', label: 'Phone', required: false, help: 'Kept for you only. Never messaged.' },
];

export const fieldsOf = (kind: ImportKind) =>
  kind === 'products' ? PRODUCT_FIELDS : CUSTOMER_FIELDS;

/** Header words → field (compared after lower-casing and dropping everything but a–z0–9). */
const SYNONYMS: Record<ImportField, string[]> = {
  title: [
    'title',
    'name',
    'productname',
    'product',
    'producttitle',
    'item',
    'itemname',
    'nom',
    'titre',
  ],
  description: ['description', 'desc', 'details', 'summary', 'about', 'productdescription'],
  price: [
    'price',
    'amount',
    'cost',
    'pricengn',
    'pricenaira',
    'sellingprice',
    'priceinnaira',
    'prix',
    'saleprice',
  ],
  currency: ['currency', 'currencycode', 'devise'],
  category: ['category', 'categories', 'collection', 'niche', 'productcategory'],
  type: ['type', 'producttype', 'format', 'kind'],
  cover_image_url: [
    'cover',
    'coverimage',
    'coverimageurl',
    'image',
    'imageurl',
    'thumbnail',
    'thumbnailurl',
    'coverurl',
    'photo',
    'picture',
  ],
  tags: ['tags', 'keywords', 'labels', 'tag'],
  name: ['name', 'fullname', 'customername', 'buyername', 'purchasername', 'firstname'],
  email: [
    'email',
    'emailaddress',
    'email address',
    'customeremail',
    'purchaseremail',
    'buyeremail',
    'mail',
  ],
  phone: ['phone', 'phonenumber', 'mobile', 'whatsapp', 'telephone', 'tel'],
};

/** Unconfirmed source presets: header words tried before the synonyms. */
const PRESETS: Partial<Record<ImportSourceId, Partial<Record<ImportField, string[]>>>> = {
  selar: {
    title: ['productname', 'name'],
    price: ['price', 'amount'],
    currency: ['currency'],
    cover_image_url: ['image', 'productimage'],
    email: ['customeremail', 'email'],
    name: ['customername'],
  },
  gumroad: {
    title: ['name'],
    price: ['price'],
    cover_image_url: ['thumbnailurl', 'previewurl'],
    email: ['purchaseremail', 'email'],
    name: ['purchasername', 'fullname'],
  },
  patreon: {
    title: ['title', 'tier'],
    price: ['pledgeamount', 'price'],
    email: ['email'],
    name: ['name'],
  },
};

export const norm = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, '');

/** First matching column for each field (a column fills one field at most). */
export function autoMap(kind: ImportKind, headers: string[], source: ImportSourceId | null) {
  const used = new Set<string>();
  const normed = headers.map((h) => ({ h, n: norm(h) }));
  const preset = (source && PRESETS[source]) || {};
  return fieldsOf(kind).map(({ field }) => {
    const words = [...(preset[field] ?? []), ...SYNONYMS[field].map(norm)];
    let column: string | null = null;
    for (const w of words) {
      const hit = normed.find((c) => c.n === w && !used.has(c.h));
      if (hit) {
        column = hit.h;
        break;
      }
    }
    if (column) used.add(column);
    return { field, column };
  });
}

// ── Sources ───────────────────────────────────────────────────────────────────

const UNCONFIRMED =
  'Unconfirmed preset: we haven’t checked it against a real export yet. Check the columns on the next screen.';

function guessSteps(name: string, what: string) {
  return [
    `Sign in to ${name} on a computer.`,
    `Look for an export or download option for your ${what} (often under ${what === 'customers' ? 'Customers or Audience' : 'Products'} or Settings).`,
    'Download the CSV file and send it to your phone (email, Drive or WhatsApp).',
    'Come back here and choose the file.',
  ];
}

export function sourcesFor(kind: ImportKind): ImportSource[] {
  const what = kind === 'products' ? 'products' : 'customers';
  return [
    {
      id: 'nexa_template',
      name: 'Nexa template',
      confirmed: true,
      note: null,
      help: {
        title: 'Use our template',
        steps: [
          'Download the template and open it in Excel, Google Sheets or Numbers.',
          kind === 'products'
            ? 'Add one product per row. Only the title is required.'
            : 'Add one customer per row. Only the email is required.',
          'Save it as CSV (in Excel: File → Save As → CSV UTF-8).',
          'Come back here and choose the file.',
        ],
      },
    },
    {
      id: 'selar',
      name: 'Selar',
      confirmed: false,
      note: UNCONFIRMED,
      help: { title: `Export your ${what} from Selar`, steps: guessSteps('Selar', what) },
    },
    {
      id: 'gumroad',
      name: 'Gumroad',
      confirmed: false,
      note: UNCONFIRMED,
      help: { title: `Export your ${what} from Gumroad`, steps: guessSteps('Gumroad', what) },
    },
    {
      id: 'patreon',
      name: 'Patreon',
      confirmed: false,
      note:
        kind === 'products'
          ? `${UNCONFIRMED} Memberships aren’t available on Nexa yet, so tiers will be skipped.`
          : UNCONFIRMED,
      help: { title: `Export your ${what} from Patreon`, steps: guessSteps('Patreon', what) },
    },
    {
      id: 'other',
      name: 'Somewhere else',
      confirmed: true,
      note: null,
      help: {
        title: 'Any CSV file',
        steps: [
          'Export or save your list as a CSV file.',
          'Make sure the first row has the column names.',
          'Come back here and choose the file. We’ll match the columns for you.',
        ],
      },
    },
  ];
}

// ── Templates ─────────────────────────────────────────────────────────────────

export const TEMPLATE_CSV: Record<ImportKind, string> = {
  products: [
    'title,description,price,currency,category,type,cover_image_url,tags',
    '"Lagos Food Photography Guide","A 40-page guide to shooting food with your phone.",5000,NGN,Photography,Ebook,https://example.com/cover.jpg,"photography,food"',
    '"Canva Templates for Small Shops","30 editable flyer templates.","₦3,500",NGN,Design,Template,,"canva,templates"',
    '',
  ].join('\r\n'),
  customers: ['name,email,phone', 'Bola Ade,bola@example.com,', ''].join('\r\n'),
};

// ── Types and categories ──────────────────────────────────────────────────────

export type TypeMatch =
  | { ok: true; code: string; name: string; guessed: boolean }
  | { ok: false; reason: 'MEMBERSHIPS_UNAVAILABLE' | 'UNSUPPORTED_TYPE' };

const TYPE_WORDS: [RegExp, string][] = [
  [/membership|subscription|\btier\b|pledge|patron|recurring|monthly/, 'MEMBERSHIP'],
  [
    /physical|shipping|deliver(y|ed)|coaching|consult|\bcall\b|session|service|event|ticket|webinar|course seat/,
    'UNSUPPORTED',
  ],
  [/study|notes|revision|summary/, 'A10'],
  [/printable|worksheet|planner|journal/, 'A11'],
  [/e-?book|guide|pdf|\bbook\b|handbook|manual/, 'A1'],
  [/video|course|masterclass|class|lesson|tutorial/, 'A6'],
  [/music|audio|beat|sample|podcast|sound|instrumental/, 'A4'],
  [/stock|footage|photo pack|photos/, 'A5'],
  [/spreadsheet|tracker|excel|sheet|budget/, 'A7'],
  [/notion|airtable/, 'I4'],
  [/template|canva/, 'A2'],
  [/design|font|icon|mockup|preset|brush|graphic|logo/, 'A3'],
  [/code|plugin|script|theme|source|app/, 'A8'],
  [/prompt|\bai\b|chatgpt/, 'A9'],
  [/link|digital download|download/, 'A2'],
];

const DEFAULT_TYPE = 'A1';

/** The row's type text (or, when empty, its title) → a Nexa product type. */
export function matchType(typeText: string, title: string): TypeMatch {
  const text = typeText.trim().toLowerCase();
  const pick = (code: string, guessed: boolean): TypeMatch => ({
    ok: true,
    code,
    name: productTypes.find((t) => t.code === code)!.name,
    guessed,
  });
  if (text) {
    for (const [re, code] of TYPE_WORDS) {
      if (!re.test(text)) continue;
      if (code === 'MEMBERSHIP') return { ok: false, reason: 'MEMBERSHIPS_UNAVAILABLE' };
      if (code === 'UNSUPPORTED') return { ok: false, reason: 'UNSUPPORTED_TYPE' };
      return pick(code, false);
    }
    return { ok: false, reason: 'UNSUPPORTED_TYPE' };
  }
  const t = title.toLowerCase();
  for (const [re, code] of TYPE_WORDS) {
    if (code === 'MEMBERSHIP' || code === 'UNSUPPORTED') continue;
    if (re.test(t)) return pick(code, true);
  }
  return pick(DEFAULT_TYPE, true);
}

const CATEGORY_WORDS: Record<string, string[]> = {
  fashion: ['fashion', 'textiles', 'clothing', 'sewing', 'ankara', 'style'],
  education: [
    'education',
    'exam',
    'exams',
    'examprep',
    'school',
    'study',
    'learning',
    'jamb',
    'waec',
  ],
  tech: ['tech', 'technology', 'coding', 'programming', 'software', 'developer', 'code'],
  music: ['music', 'beats', 'audio', 'musicbeats'],
  food: ['food', 'cooking', 'recipes', 'recipe', 'foodcooking'],
  beauty: ['beauty', 'skincare', 'makeup', 'hair', 'beautyskincare'],
  design: ['design', 'branding', 'graphics', 'graphicdesign', 'designbranding'],
  art: ['art', 'illustration', 'drawing', 'artillustration'],
  business: [
    'business',
    'money',
    'marketing',
    'finance',
    'entrepreneurship',
    'productivity',
    'businessmoney',
  ],
  fitness: ['fitness', 'wellness', 'health', 'workout', 'fitnesswellness'],
  photography: ['photography', 'photo', 'video', 'photographyvideo', 'videography'],
  books: ['books', 'writing', 'fiction', 'poetry', 'bookswriting', 'ebooks'],
};

/** Words that point at a prohibited category (checked against the admin list's slugs). */
const PROHIBITED_WORDS: Record<string, string[]> = {
  'betting-tips': ['betting', 'bettingtips', 'sportsbetting', 'bettips', 'odds', 'sureodds'],
  'adult-content': ['adult', 'adultcontent', 'nsfw', '18'],
  'food-items': ['fooditems', 'snacks'],
  drugs: ['drugs', 'medicine', 'medicines'],
  weapons: ['weapons', 'guns'],
  'counterfeit-goods': ['counterfeit', 'pirated', 'replica', 'crackedsoftware'],
  'leaked-exams': ['leakedexams', 'examleaks', 'leaks', 'expo'],
  'hacking-accounts': ['hacking', 'hackedaccounts', 'hacks'],
  'money-doubling': ['moneydoubling', 'investmentscheme', 'doubleyourmoney'],
};

export type CategoryMatch =
  | { kind: 'allowed'; slug: string; name: string }
  | { kind: 'prohibited'; slug: string; name: string }
  | { kind: 'none' };

/**
 * A category value from the file. `prohibited(slug)` is the admin list (name or null).
 * Prohibited wins over allowed when both match.
 */
export function matchCategory(
  value: string,
  prohibited: (slug: string) => string | null,
  prohibitedList: { slug: string; name: string }[],
): CategoryMatch {
  const n = norm(value);
  if (!n) return { kind: 'none' };
  for (const p of prohibitedList) {
    const words = [norm(p.slug), norm(p.name), ...(PROHIBITED_WORDS[p.slug] ?? [])];
    if (words.includes(n) && prohibited(p.slug))
      return { kind: 'prohibited', slug: p.slug, name: p.name };
  }
  for (const c of categories) {
    const words = [norm(c.slug), norm(c.name), ...(CATEGORY_WORDS[c.slug] ?? [])];
    if (words.includes(n)) return { kind: 'allowed', slug: c.slug, name: c.name };
  }
  return { kind: 'none' };
}
