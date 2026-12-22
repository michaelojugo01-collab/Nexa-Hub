/**
 * R2 sample CSV files (tests, Dev settings and screenshots). Made up; no real platform's export.
 */

const TOPICS = [
  ['Lagos Street Food Photo Guide', 'Photography', 'Ebook'],
  ['Canva Flyers for Small Shops', 'Design', 'Template'],
  ['Monthly Budget Tracker', 'Business', 'Spreadsheet'],
  ['Afrobeat Drum Loops Vol', 'Music', 'Audio'],
  ['Beginner Crochet Patterns', 'Fashion', 'Printable'],
  ['Jollof Rice Masterclass', 'Food', 'Video course'],
  ['Skincare Routine Planner', 'Beauty', 'Printable'],
  ['Brand Identity Starter Kit', 'Design', 'Design assets'],
  ['Freelancer Contract Pack', 'Business', 'Template'],
  ['Home Workout Plan', 'Fitness', 'Ebook'],
] as const;

const PRICES = [
  '5000',
  '₦3,500',
  'N2,000',
  '₦12,000',
  '7500',
  'NGN 4,500',
  '₦1,500',
  '9000',
  '₦25,000',
  '3000',
];

const q = (s: string) => (/[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** 50 clean products (Nexa template columns): all become drafts, none skipped. */
export const IMPORT_CSV_CLEAN_50 = (() => {
  const lines = ['title,description,price,currency,category,type,cover_image_url,tags'];
  for (let i = 0; i < 50; i++) {
    const [topic, category, type] = TOPICS[i % TOPICS.length]!;
    const n = Math.floor(i / TOPICS.length) + 1;
    lines.push(
      [
        q(`${topic} ${n}`),
        q(`Part ${n} of our ${topic.toLowerCase()} series, made in Lagos.`),
        q(PRICES[i % PRICES.length]!),
        'NGN',
        category,
        type,
        `https://cdn.example.com/covers/${i + 1}.jpg`,
        q('lagos,digital'),
      ].join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
})();

/**
 * A messy Excel export: BOM, semicolons, CRLF, quoted separators and line breaks, an empty
 * row, an extra column, odd header words, and every skip and needs-attention reason.
 */
export const IMPORT_CSV_MESSY = [
  '\uFEFFProduct Name;Price (₦);Notes;Category;Product type;Cover Image;Description',
  'Ankara Sewing Patterns;N5,000;best seller;Fashion;Printable;https://cdn.example.com/a.jpg;"Six patterns; sizes 8–18"',
  '"Excel Cheat Sheet";5000;;Business;Spreadsheet;;"Formulas, shortcuts and ""tricks"""',
  ';₦2,500;no title here;Design;Template;;',
  'Sure Odds Weekend Pack;₦3,000;;Betting tips;Ebook;;',
  'Mini Sticker Pack;₦50;;Design;Design assets;;',
  'VIP Monthly Membership;₦2,000;;Business;Membership;;',
  'One-on-one Coaching Call;₦20,000;;Business;Coaching call;;',
  ';;;;;;',
  'Pottery Basics;₦4,000;;Crafts;Ebook;;',
  'Portrait Lightroom Presets;$12.99;;Photography;Preset;;',
  'Ankara Sewing Patterns;N5,000;duplicate row;Fashion;Printable;;',
  'Logo Templates;₦6,000;;Design;Template;http://insecure.example.com/logo.jpg;',
  'Wedding Invite Templates;₦4,500;;Design;Template;https://images.example.invalid/missing.jpg;',
  '"Abuja Food Guide";"₦1,000";;Food;Ebook;;"Where to eat in Abuja,',
  'by area"',
  'Spreadsheet Price Book;abc;;Business;Spreadsheet;;',
  'Product Photo Backdrops;"₦5.000,00";;Photography;Stock photos;;',
  '',
].join('\r\n');

/** 600 rows: over the 500-row limit (TOO_MANY_ROWS before anything is made). */
export const IMPORT_CSV_OVER_LIMIT = (() => {
  const lines = ['title,price'];
  for (let i = 1; i <= 600; i++) lines.push(`Sample product ${i},5000`);
  return `${lines.join('\n')}\n`;
})();

/** Foreign prices (Gumroad-style words): every row needs a naira price set by the seller. */
export const IMPORT_CSV_FOREIGN = [
  'name,price,currency,description',
  'Notion Life Planner,$12.99,,A Notion system for goals and habits.',
  'Watercolour Brush Set,£8,,Procreate brushes.',
  'Lightroom Mobile Presets,"€10,50",,Twenty presets.',
  'Productivity Prompts,25,USD,Prompts for planning your week.',
  'Tiny Icon Pack,$0.50,,Ten icons.',
  'Safari Photo Pack,KES 500,,Stock photos from Nairobi.',
  '',
].join('\n');

/** Customers: one bad email, one duplicate, one that bounces, the rest fine. */
export const IMPORT_CSV_CUSTOMERS = [
  'Full Name,Email Address,Phone',
  'Bola Ade,bola@example.com,08031110001',
  'Ifeoma Nwosu,ifeoma@example.com,',
  'Musa Bello,not-an-email,08031110003',
  'Bola A.,BOLA@example.com,',
  'Kemi Johnson,kemi@bounce.test,',
  'Tobi Adeyemi,tobi@example.com,08031110006',
  'Halima Yusuf,halima@example.com,',
  '',
].join('\r\n');

/** Windows-1252 bytes (Excel's "CSV (Comma delimited)" on Windows) for a small file. */
export function cp1252Bytes(text: string): Uint8Array {
  const back: Record<number, number> = {
    0x20ac: 0x80,
    0x201a: 0x82,
    0x2026: 0x85,
    0x2018: 0x91,
    0x2019: 0x92,
    0x201c: 0x93,
    0x201d: 0x94,
    0x2022: 0x95,
    0x2013: 0x96,
    0x2014: 0x97,
  };
  return Uint8Array.from(
    [...text].map((ch) => {
      const cp = ch.codePointAt(0)!;
      return cp < 0x100 ? cp : (back[cp] ?? 0x3f);
    }),
  );
}

export const IMPORT_CSV_CP1252 =
  'title,price,category,description\r\nCafé Recipes – Volume 1,"₦4,000",Food,Crème and “sauces”\r\n'.replace(
    '₦',
    'N',
  );
