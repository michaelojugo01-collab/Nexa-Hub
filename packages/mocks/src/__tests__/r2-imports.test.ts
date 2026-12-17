import { describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  type ApiClient,
  type ImportKind,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { decodeCsvBytes, detectSeparator, parseCsv, utf8Bytes } from '../imports/csv';
import {
  cp1252Bytes,
  IMPORT_CSV_CLEAN_50,
  IMPORT_CSV_CP1252,
  IMPORT_CSV_CUSTOMERS,
  IMPORT_CSV_FOREIGN,
  IMPORT_CSV_MESSY,
  IMPORT_CSV_OVER_LIMIT,
} from '../imports/fixtures';
import { parsePrice, suggestNaira } from '../imports/prices';
import { checkCoverUrl, CONSENT_TEXT_VERSION } from '../imports/server';

/**
 * R2 imports by CSV (all proposed). Every rule is the server's: parsing, prices, duplicates,
 * consent, limits. Imported products are drafts; publishing goes through the normal F4 checks.
 */
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const CHIDI = '+2348055550000';

const ALL = ['imports', 'importCustomers', 'importInvites'];

function setup(on: string[] = ALL, jobMs = 0) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f), importJobMs: jobMs });
  const fetch = backend.fetch();
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  async function admin(email: string) {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  let n = 0;
  const key = () => `r2-test-key-${(n++).toString().padStart(8, '0')}`;

  /** Upload bytes the way the app's mock does (ticket, simulated PUT, start). */
  async function upload(
    api: ApiClient,
    csv: string | Uint8Array,
    opts: { kind?: ImportKind; fileName?: string; consentId?: string | null; source?: never } = {},
  ) {
    const bytes = typeof csv === 'string' ? utf8Bytes(csv) : csv;
    const kind = opts.kind ?? 'products';
    const ticket = await api.requestImportUpload({
      kind,
      fileName: opts.fileName ?? 'products.csv',
      contentType: 'text/csv',
      sizeBytes: bytes.length,
      consentId: opts.consentId ?? null,
    });
    await backend.imports.receiveUpload(ticket.uploadId, bytes);
    return api.startImport(
      {
        kind,
        uploadId: ticket.uploadId,
        source: opts.source ?? null,
        consentId: opts.consentId ?? null,
      },
      key(),
    );
  }
  async function run(api: ApiClient, csv: string | Uint8Array) {
    const imp = await upload(api, csv);
    return api.confirmImport(imp.id, imp.version, key());
  }
  async function rows(api: ApiClient, id: string) {
    return (await api.listImportRows(id, { limit: 100 } as never)).data;
  }
  async function consent(
    api: ApiClient,
    purpose: 'customer_upload' | 'customer_email',
    importId?: string,
  ) {
    return api.recordImportConsent({
      purpose,
      textVersion: CONSENT_TEXT_VERSION,
      confirmed: true,
      importId: importId ?? null,
    });
  }
  return { backend, flags, anon, as, admin, key, upload, run, rows, consent };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

const reasonsOf = (r: { reasons: { code: string }[] }) => r.reasons.map((x) => x.code);

describe('CSV reading (server)', () => {
  it('reads UTF-8 with a BOM, Windows-1252, and refuses UTF-16 and spreadsheets', () => {
    const bom = decodeCsvBytes(utf8Bytes('\uFEFFtitle\nA'));
    expect(bom).toEqual({ ok: true, text: 'title\nA', encoding: 'UTF-8' });
    const win = decodeCsvBytes(cp1252Bytes(IMPORT_CSV_CP1252));
    expect(win.ok && win.encoding).toBe('Windows-1252');
    expect(win.ok && win.text).toContain('Café Recipes – Volume 1');
    expect(win.ok && win.text).toContain('“sauces”');
    expect(decodeCsvBytes(Uint8Array.from([0xff, 0xfe, 0x74, 0x00]))).toEqual({
      ok: false,
      code: 'ENCODING_UNSUPPORTED',
    });
    expect(decodeCsvBytes(Uint8Array.from([0x50, 0x4b, 0x03, 0x04]))).toEqual({
      ok: false,
      code: 'FILE_NOT_CSV',
    });
  });

  it('detects the separator and keeps quoted separators, quotes and line breaks', () => {
    const text = IMPORT_CSV_MESSY.replace('\uFEFF', '');
    expect(detectSeparator(text)).toBe('semicolon');
    expect(detectSeparator('a,b,c\n1;2,3')).toBe('comma');
    expect(detectSeparator('a\tb\tc')).toBe('tab');
    const records = parseCsv(text, 'semicolon');
    const ankara = records.find((r) => r.cells[0] === 'Ankara Sewing Patterns')!;
    expect(ankara.cells[6]).toBe('Six patterns; sizes 8–18');
    expect(records.find((r) => r.cells[0] === 'Excel Cheat Sheet')!.cells[6]).toBe(
      'Formulas, shortcuts and "tricks"',
    );
    const abuja = records.find((r) => r.cells[0] === 'Abuja Food Guide')!;
    expect(abuja.cells[6]).toBe('Where to eat in Abuja,\r\nby area');
    // The empty row is dropped but row numbers stay the spreadsheet's.
    expect(records.some((r) => r.cells.every((c) => c === ''))).toBe(false);
    expect(records.find((r) => r.cells[0] === 'Pottery Basics')!.row).toBe(10);
  });

  it('reads prices as written, never converting silently', () => {
    expect(parsePrice('₦5,000')).toMatchObject({ currency: 'NGN', amountMinor: 500_000 });
    expect(parsePrice('5000')).toMatchObject({ currency: 'NGN', amountMinor: 500_000 });
    expect(parsePrice('N5,000')).toMatchObject({ currency: 'NGN', amountMinor: 500_000 });
    expect(parsePrice('NGN 4,500')).toMatchObject({ currency: 'NGN', amountMinor: 450_000 });
    expect(parsePrice('₦2,500.50')).toMatchObject({ currency: 'NGN', amountMinor: 250_050 });
    expect(parsePrice('$12.99')).toMatchObject({ currency: 'USD', amountMinor: 1299 });
    expect(parsePrice('£8')).toMatchObject({ currency: 'GBP', amountMinor: 800 });
    expect(parsePrice('10,50 €')).toMatchObject({ currency: 'EUR', amountMinor: 1050 });
    expect(parsePrice('25', { currency: 'USD' })).toMatchObject({
      currency: 'USD',
      amountMinor: 2500,
    });
    expect(parsePrice('₦5.000,00', { europeanHint: true })).toMatchObject({
      currency: 'NGN',
      amountMinor: 500_000,
    });
    expect(parsePrice('5k')).toMatchObject({ currency: 'NGN', amountMinor: 500_000 });
    expect(parsePrice('Free')).toMatchObject({ amountMinor: 0 });
    expect(parsePrice('abc').kind).toBe('unreadable');
    expect(parsePrice('').kind).toBe('none');
    // A suggestion is labelled and rounded; none for unknown currencies or tiny amounts.
    expect(suggestNaira({ text: '$12.99', currency: 'USD', amountMinor: 1299 })).toEqual({
      price: { amountKobo: 2_080_000, currency: 'NGN' },
      label: 'Suggested from a recent rate. Check it.',
    });
    expect(suggestNaira({ text: 'KES 500', currency: 'KES', amountMinor: 50_000 })).toBeNull();
    expect(suggestNaira({ text: '$0.05', currency: 'USD', amountMinor: 5 })).toBeNull();
  });

  it('checks cover links: public https images only', () => {
    expect(checkCoverUrl('https://cdn.example.com/a.jpg')).toMatch(/^https:\/\/picsum\.photos\//);
    expect(checkCoverUrl('http://cdn.example.com/a.jpg')).toBe('invalid');
    expect(checkCoverUrl('https://192.168.0.4/a.jpg')).toBe('invalid');
    expect(checkCoverUrl('https://localhost/a.jpg')).toBe('invalid');
    expect(checkCoverUrl('javascript:alert(1)')).toBe('invalid');
    expect(checkCoverUrl('https://images.example.invalid/a.jpg')).toBe('failed');
    expect(checkCoverUrl('https://cdn.example.com/page.html')).toBe('failed');
  });
});

describe('product imports (R2)', () => {
  it('50 clean rows become 50 drafts, never published, with an F9 notification', async () => {
    const { as, run, backend, rows } = setup();
    const amaka = await as(AMAKA);
    const sources = await amaka.listImportSources('products');
    expect(sources.data.map((s) => [s.id, s.confirmed])).toEqual([
      ['nexa_template', true],
      ['selar', false],
      ['gumroad', false],
      ['patreon', false],
      ['other', true],
    ]);
    const done = await run(amaka, IMPORT_CSV_CLEAN_50);
    expect(done.status).toBe('completed');
    expect(done.counts).toEqual({ rows: 50, imported: 50, needsAttention: 0, skipped: 0 });
    expect(done.summary).toBe('50 drafts');
    const all = await rows(amaka, done.id);
    expect(all).toHaveLength(50);
    const records = await backend.products.importedRecords(done.id);
    expect(records).toHaveLength(50);
    expect(records.every((p) => p.state === 'draft')).toBe(true);
    expect(records.every((p) => p.imported?.importId === done.id)).toBe(true);
    expect(records[0]!.price).toEqual({ amountKobo: 500_000, currency: 'NGN' });
    // Files are re-uploaded by the seller: every draft needs its file.
    const todo = await amaka.getImportTodo(done.id, { limit: 100 } as never);
    expect(todo.totals).toMatchObject({
      ready: 0,
      total: 50,
      progressLabel: '0 of 50 ready to publish',
    });
    expect(todo.data[0]!.missing.map((m) => m.code)).toContain('file');
    const inbox = await amaka.listNotifications();
    expect(inbox.data[0]).toMatchObject({
      event: 'import_finished',
      title: 'Your import is ready',
      target: { type: 'import', id: done.id },
    });
    expect(inbox.data[0]!.body).toContain('50 drafts');
  });

  it('the messy Excel export: every skip and needs-attention reason, as the server decides', async () => {
    const { as, upload, key, rows } = setup();
    const amaka = await as(AMAKA);
    const imp = await upload(amaka, IMPORT_CSV_MESSY, { source: 'other' as never });
    const preview = await amaka.getImportPreview(imp.id);
    expect(preview.detected).toEqual({ encoding: 'UTF-8', separator: 'semicolon', rows: 15 });
    expect(preview.mapping).toEqual([
      { field: 'title', column: 'Product Name' },
      { field: 'price', column: 'Price (₦)' },
      { field: 'currency', column: null },
      { field: 'description', column: 'Description' },
      { field: 'category', column: 'Category' },
      { field: 'type', column: 'Product type' },
      { field: 'cover_image_url', column: 'Cover Image' },
      { field: 'tags', column: null },
    ]);
    expect(preview.sample).toHaveLength(3);
    expect(preview.sample[0]).toMatchObject({
      title: 'Ankara Sewing Patterns',
      priceText: '₦5,000',
      outcome: 'imported',
    });
    const betting = preview.categories.find((c) => c.value === 'Betting tips')!;
    expect(betting).toMatchObject({
      prohibited: true,
      note: 'Not allowed on Nexa. These rows will be skipped.',
    });
    expect(preview.categories.find((c) => c.value === 'Crafts')).toMatchObject({
      categorySlug: null,
      prohibited: false,
    });

    const done = await amaka.confirmImport(imp.id, imp.version, key());
    const all = await rows(amaka, done.id);
    const by = (title: string | null) => all.filter((r) => r.title === title);
    expect(reasonsOf(by(null)[0]!)).toEqual(['MISSING_TITLE']);
    expect(reasonsOf(by('Sure Odds Weekend Pack')[0]!)).toEqual(['PROHIBITED_CATEGORY']);
    expect(reasonsOf(by('Mini Sticker Pack')[0]!)).toEqual(['PRICE_BELOW_MINIMUM']);
    expect(reasonsOf(by('VIP Monthly Membership')[0]!)).toEqual(['MEMBERSHIPS_UNAVAILABLE']);
    expect(by('VIP Monthly Membership')[0]!.reasons[0]!.message).toBe(
      'Memberships aren’t available yet.',
    );
    expect(reasonsOf(by('One-on-one Coaching Call')[0]!)).toEqual(['UNSUPPORTED_TYPE']);
    expect(by('Ankara Sewing Patterns').map((r) => r.outcome)).toEqual(['imported', 'skipped']);
    expect(reasonsOf(by('Ankara Sewing Patterns')[1]!)).toEqual(['DUPLICATE']);
    expect(reasonsOf(by('Logo Templates')[0]!)).toEqual(['INVALID_URL']);
    expect(reasonsOf(by('Spreadsheet Price Book')[0]!)).toEqual(['PRICE_UNREADABLE']);
    // Needs attention: still a draft, with a fix button.
    expect(reasonsOf(by('Pottery Basics')[0]!)).toEqual(['NO_CATEGORY_MATCH']);
    expect(by('Pottery Basics')[0]!.fix).toEqual({ label: 'Choose a category', step: 'details' });
    expect(reasonsOf(by('Portrait Lightroom Presets')[0]!)).toEqual(['NO_NAIRA_PRICE']);
    expect(by('Portrait Lightroom Presets')[0]!.originalPrice).toEqual({
      text: '$12.99',
      currency: 'USD',
      amountMinor: 1299,
    });
    expect(reasonsOf(by('Excel Cheat Sheet')[0]!)).toEqual(['KEYWORD_FLAGGED']);
    expect(reasonsOf(by('Wedding Invite Templates')[0]!)).toEqual(['COVER_NOT_FETCHED']);
    expect(by('Wedding Invite Templates')[0]!.fix?.step).toBe('cover');
    expect(by('Abuja Food Guide')[0]!.outcome).toBe('imported');
    expect(by('Product Photo Backdrops')[0]!.outcome).toBe('imported');
    expect(done.counts).toEqual({ rows: 15, imported: 3, needsAttention: 4, skipped: 8 });
    expect(done.summary).toBe('7 drafts, 8 skipped');
    // The report download is the server's CSV.
    const link = await amaka.createImportReportLink(done.id);
    expect(link.fileName).toMatch(/^nexa-import-report-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('Windows-1252 files are read; the mapping can be changed and categories chosen', async () => {
    const { as, upload, key, backend } = setup();
    const amaka = await as(AMAKA);
    const imp = await upload(amaka, cp1252Bytes(IMPORT_CSV_CP1252));
    const preview = await amaka.getImportPreview(imp.id);
    expect(preview.detected.encoding).toBe('Windows-1252');
    expect(preview.sample[0]).toMatchObject({
      title: 'Café Recipes – Volume 1',
      priceText: '₦4,000',
      categoryName: 'Food & cooking',
    });
    // Stale version refused; a column can't fill two fields.
    expect(await code(amaka.saveImportMapping(imp.id, { mapping: [], expectedVersion: 99 }))).toBe(
      'VERSION_CONFLICT',
    );
    expect(
      await code(
        amaka.saveImportMapping(imp.id, {
          mapping: [
            { field: 'title', column: 'title' },
            { field: 'description', column: 'title' },
          ],
          expectedVersion: preview.version,
        }),
      ),
    ).toBe('COLUMN_USED_TWICE');
    const saved = await amaka.saveImportMapping(imp.id, {
      mapping: [
        { field: 'title', column: 'title' },
        { field: 'price', column: 'price' },
        { field: 'category', column: 'category' },
      ],
      categories: [{ value: 'Food', categorySlug: 'books' }],
      expectedVersion: preview.version,
    });
    expect(saved.version).toBe(preview.version + 1);
    expect(saved.sample[0]!.categoryName).toBe('Books & writing');
    // Without a title column it can't run.
    const noTitle = await amaka.saveImportMapping(imp.id, {
      mapping: [{ field: 'price', column: 'price' }],
      expectedVersion: saved.version,
    });
    expect(await code(amaka.confirmImport(imp.id, noTitle.version, key()))).toBe(
      'REQUIRED_COLUMN_MISSING',
    );
    const back = await amaka.saveImportMapping(imp.id, {
      mapping: [
        { field: 'title', column: 'title' },
        { field: 'price', column: 'price' },
        { field: 'category', column: 'category' },
        { field: 'description', column: 'description' },
      ],
      expectedVersion: noTitle.version,
    });
    const done = await amaka.confirmImport(imp.id, back.version, key());
    const [p] = await backend.products.importedRecords(done.id);
    expect(p).toMatchObject({
      title: 'Café Recipes – Volume 1',
      categorySlug: 'books',
      description: 'Crème and “sauces”',
    });
  });

  it('foreign prices: original kept, a labelled suggestion, never applied; the seller sets naira', async () => {
    const { as, run, rows, key } = setup();
    const amaka = await as(AMAKA);
    const done = await run(amaka, IMPORT_CSV_FOREIGN);
    const all = await rows(amaka, done.id);
    expect(
      all.every((r) => r.outcome === 'needs_attention' && reasonsOf(r).includes('NO_NAIRA_PRICE')),
    ).toBe(true);
    expect(all.map((r) => r.originalPrice?.text)).toEqual([
      '$12.99',
      '£8',
      '€10,50',
      '25',
      '$0.50',
      'KES 500',
    ]);
    expect(all[3]!.originalPrice).toEqual({ text: '25', currency: 'USD', amountMinor: 2500 });
    const todo = await amaka.getImportTodo(done.id);
    const planner = todo.data.find((t) => t.title === 'Notion Life Planner')!;
    expect(planner.price).toBeNull();
    expect(planner.suggestedPrice).toEqual({
      price: { amountKobo: 2_080_000, currency: 'NGN' },
      label: 'Suggested from a recent rate. Check it.',
    });
    expect(todo.data.find((t) => t.title === 'Safari Photo Pack')!.suggestedPrice).toBeNull();
    expect(planner.missing[0]).toEqual({
      code: 'naira_price',
      label: 'Set the naira price',
      step: 'details',
    });
    // Bulk price: the server applies the ₦100 minimum through the products rules.
    const ids = todo.data.map((t) => t.productId);
    const low = await amaka.bulkUpdateImportDrafts(done.id, {
      productIds: ids.slice(0, 2),
      price: { amountKobo: 5_000, currency: 'NGN' },
    });
    expect(low.results.map((r) => [r.outcome, r.code])).toEqual([
      ['refused', 'PRICE_TOO_LOW'],
      ['refused', 'PRICE_TOO_LOW'],
    ]);
    const set = await amaka.bulkUpdateImportDrafts(done.id, {
      productIds: ids,
      price: { amountKobo: 1_500_000, currency: 'NGN' },
    });
    expect(set.summary).toBe('6 products updated');
    const after = await amaka.getImportTodo(done.id);
    expect(after.data.every((t) => t.missing.every((m) => m.code !== 'naira_price'))).toBe(true);
    expect(after.data.every((t) => t.suggestedPrice === null)).toBe(true);
    expect(
      await code(
        amaka.bulkUpdateImportDrafts(done.id, {
          productIds: ['prd_not_mine'],
          price: { amountKobo: 1_500_000, currency: 'NGN' },
        }),
      ),
    ).toBe('VALIDATION_ERROR');
    void key;
  });

  it('publish selected goes through the normal F4 checks: file, prohibited, keywords', async () => {
    const { as, run, key, backend } = setup();
    const amaka = await as(AMAKA);
    const done = await run(amaka, IMPORT_CSV_MESSY);
    const records = await backend.products.importedRecords(done.id);
    const ankara = records.find((p) => p.title === 'Ankara Sewing Patterns')!;
    const cheat = records.find((p) => p.title === 'Excel Cheat Sheet')!;
    // Not ready: no file yet. Refused with the products server's own code.
    const first = await amaka.publishImportDrafts(done.id, { productIds: [ankara.id] }, key());
    expect(first.results[0]).toMatchObject({ outcome: 'refused', code: 'ASSET_NOT_READY' });
    // Make both publishable (file, cover, rights as F4 needs), then publish.
    for (const p of [ankara, cheat]) {
      p.mainAssetId = 'ast_x';
      p.assets = [
        {
          id: 'ast_x',
          kind: 'main',
          status: 'ready',
          fileName: 'a.pdf',
          sizeBytes: 10,
          contentType: 'application/pdf',
        } as never,
      ];
      p.coverUrl ??= 'https://picsum.photos/seed/x/800/600';
      p.rightsDeclaredAt = new Date().toISOString();
      p.price ??= { amountKobo: 500_000, currency: 'NGN' };
    }
    const todo = await amaka.getImportTodo(done.id);
    expect(todo.data.find((t) => t.productId === ankara.id)!.ready).toBe(true);
    // Flagged words don't block: the listing goes to review.
    expect(todo.data.find((t) => t.productId === cheat.id)).toMatchObject({ ready: true });
    const res = await amaka.publishImportDrafts(
      done.id,
      { productIds: [ankara.id, cheat.id] },
      key(),
    );
    expect(res.results.map((r) => r.outcome)).toEqual(['published', 'in_review']);
    expect(res.summary).toBe('1 published, 1 sent for review');
    expect(res.totals.published).toBe(2);
    // The same key returns the same result (no double publish).
    const k = key();
    const a = await amaka.publishImportDrafts(done.id, { productIds: [ankara.id] }, k);
    const b = await amaka.publishImportDrafts(done.id, { productIds: [ankara.id] }, k);
    expect(b).toEqual(a);
  });

  it('re-importing the same file: live products skipped, earlier drafts updated, no copies', async () => {
    const { as, run, rows, backend } = setup();
    const amaka = await as(AMAKA);
    const first = await run(amaka, IMPORT_CSV_CLEAN_50);
    const made = await backend.products.importedRecords(first.id);
    // One of them went live in the meantime.
    made[0]!.state = 'live';
    const again = await run(amaka, IMPORT_CSV_CLEAN_50);
    const all = await rows(amaka, again.id);
    expect(reasonsOf(all[0]!)).toEqual(['DUPLICATE']);
    expect(all[0]!.reasons[0]!.message).toBe('Already in your store.');
    expect(all.slice(1).every((r) => reasonsOf(r).includes('UPDATED_DRAFT'))).toBe(true);
    const index = await backend.products.importIndex('amakaskincare');
    expect(index.filter((p) => p.title === made[1]!.title)).toHaveLength(1);
    expect(index.filter((p) => p.importId)).toHaveLength(50);
    expect(again.summary).toBe('49 drafts, 1 skipped');
  });

  it('file errors: not CSV, too large, too many rows, wrong encoding, empty', async () => {
    const { as, upload } = setup();
    const amaka = await as(AMAKA);
    expect(
      await code(
        amaka.requestImportUpload({
          kind: 'products',
          fileName: 'shop.xlsx',
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          sizeBytes: 10,
        }),
      ),
    ).toBe('FILE_NOT_CSV');
    const big = amaka.requestImportUpload({
      kind: 'products',
      fileName: 'a.csv',
      contentType: 'text/csv',
      sizeBytes: 6 * 1024 * 1024,
    });
    await expect(big).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
      details: { maxBytes: 5 * 1024 * 1024 },
    });
    await expect(upload(amaka, IMPORT_CSV_OVER_LIMIT)).rejects.toMatchObject({
      code: 'TOO_MANY_ROWS',
      details: { maxRows: 500, rows: 600 },
    });
    expect(await code(upload(amaka, Uint8Array.from([0xff, 0xfe, 0x74, 0x00, 0x69, 0x00])))).toBe(
      'ENCODING_UNSUPPORTED',
    );
    // A spreadsheet renamed to .csv: the server reads the bytes, not the name.
    expect(await code(upload(amaka, Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])))).toBe(
      'FILE_NOT_CSV',
    );
    expect(await code(upload(amaka, 'title,price\n'))).toBe('FILE_EMPTY');
  });

  it('one open import per kind; cancel keeps the drafts already made', async () => {
    vi.useFakeTimers();
    try {
      const { as, upload, key, backend } = setup(ALL, 10_000);
      const amaka = await as(AMAKA);
      const imp = await upload(amaka, IMPORT_CSV_CLEAN_50);
      expect(await code(upload(amaka, IMPORT_CSV_FOREIGN))).toBe('IMPORT_IN_PROGRESS');
      const running = await amaka.confirmImport(imp.id, imp.version, key());
      expect(running).toMatchObject({
        status: 'running',
        canCancel: true,
        progress: { done: 0, total: 50, percent: 0 },
      });
      await vi.advanceTimersByTimeAsync(4_000);
      const mid = await amaka.getImport(imp.id);
      expect(mid.status).toBe('running');
      expect(mid.progress!.done).toBeGreaterThanOrEqual(15);
      expect(mid.progress!.done).toBeLessThan(50);
      const cancelled = await amaka.cancelImport(imp.id);
      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.summary).toMatch(/^Cancelled: \d+ drafts$/);
      const kept = await backend.products.importedRecords(imp.id);
      expect(kept.length).toBe(cancelled.counts.imported);
      expect(kept.length).toBeGreaterThan(0);
      await vi.advanceTimersByTimeAsync(20_000);
      expect((await backend.products.importedRecords(imp.id)).length).toBe(kept.length);
      expect(await code(amaka.cancelImport(imp.id))).toBe('NOT_CANCELLABLE');
      // A new import can start now.
      expect((await upload(amaka, IMPORT_CSV_FOREIGN)).status).toBe('ready_for_review');
    } finally {
      vi.useRealTimers();
    }
  });

  it('prohibited categories and keywords follow the admin lists as they are now', async () => {
    const { as, run, rows } = setup();
    const amaka = await as(AMAKA);
    const csv =
      'title,category\nForex Signals Course,Money doubling\nWAEC Leaked Answers,Education\nHome Workout,Fitness\n';
    const done = await run(amaka, csv);
    const all = await rows(amaka, done.id);
    expect(reasonsOf(all[0]!)).toEqual(['PROHIBITED_CATEGORY']);
    expect(all[0]!.reasons[0]!.message).toBe(
      '““Money doubling” and investment schemes” isn’t allowed on Nexa.',
    );
    expect(reasonsOf(all[1]!)).toContain('KEYWORD_FLAGGED');
    expect(all[2]!.outcome).toBe('needs_attention');
    expect(reasonsOf(all[2]!)).toEqual(['NO_NAIRA_PRICE']);
  });
});

describe('customer imports (R2, NDPA)', () => {
  it('needs a recorded consent before any upload, single use', async () => {
    const { as, upload, consent, backend } = setup();
    const adaeze = await as(ADAEZE);
    expect(await code(upload(adaeze, IMPORT_CSV_CUSTOMERS, { kind: 'customers' }))).toBe(
      'CONSENT_REQUIRED',
    );
    const text = await adaeze.getImportConsentText('customer_upload');
    expect(text).toMatchObject({
      draft: true,
      version: CONSENT_TEXT_VERSION,
      lawfulBasis: 'legitimate_interest',
    });
    expect(
      await code(
        adaeze.recordImportConsent({
          purpose: 'customer_upload',
          textVersion: 'old',
          confirmed: true,
        }),
      ),
    ).toBe('VERSION_CONFLICT');
    const c = await consent(adaeze, 'customer_upload');
    const imp = await upload(adaeze, IMPORT_CSV_CUSTOMERS, {
      kind: 'customers',
      consentId: c.id,
      fileName: 'customers.csv',
    });
    expect(imp.kind).toBe('customers');
    const user = await backend.auth.findUserById('usr_adaeze');
    expect(backend.imports.consentsOf(user!.id)[0]).toMatchObject({
      purpose: 'customer_upload',
      importId: imp.id,
    });
    // The consent was used.
    await adaeze.cancelImport(imp.id);
    expect(
      await code(upload(adaeze, IMPORT_CSV_CUSTOMERS, { kind: 'customers', consentId: c.id })),
    ).toBe('CONSENT_REQUIRED');
  });

  it('emails checked and de-duplicated; contacts visible only to their seller', async () => {
    const { as, upload, consent, key, rows, backend } = setup();
    const adaeze = await as(ADAEZE);
    const c = await consent(adaeze, 'customer_upload');
    const imp = await upload(adaeze, IMPORT_CSV_CUSTOMERS, { kind: 'customers', consentId: c.id });
    const preview = await adaeze.getImportPreview(imp.id);
    expect(preview.mapping).toEqual([
      { field: 'email', column: 'Email Address' },
      { field: 'name', column: 'Full Name' },
      { field: 'phone', column: 'Phone' },
    ]);
    const done = await adaeze.confirmImport(imp.id, imp.version, key());
    expect(done.counts).toEqual({ rows: 7, imported: 5, needsAttention: 0, skipped: 2 });
    expect(done.summary).toBe('5 customers, 2 skipped');
    expect(done.inviteStatus).toBe('not_sent');
    const all = await rows(adaeze, done.id);
    expect(reasonsOf(all[2]!)).toEqual(['INVALID_EMAIL']);
    expect(reasonsOf(all[3]!)).toEqual(['DUPLICATE_EMAIL']);
    expect(all[0]!.contact).toEqual({
      name: 'Bola Ade',
      email: 'bola@example.com',
      phone: '08031110001',
    });
    // Another seller can't see the import or its contacts.
    const amaka = await as(AMAKA);
    expect(await code(amaka.getImport(done.id))).toBe('NOT_FOUND');
    expect(await code(amaka.listImportRows(done.id))).toBe('NOT_FOUND');
    expect(backend.imports.contactsOf('usr_amaka')).toHaveLength(0);
    // The admin sees counts per reason, never names or emails.
    const ola = await setupAdmin(backend);
    const detail = await ola.getImport(done.id);
    expect(JSON.stringify(detail)).not.toContain('@example.com');
    expect(detail.reasons).toEqual([
      { code: 'INVALID_EMAIL', message: 'Invalid email', rows: 1 },
      { code: 'DUPLICATE_EMAIL', message: 'Duplicate email', rows: 1 },
    ]);
    // The seller can delete the list any time.
    await adaeze.deleteImportContacts(done.id);
    expect(backend.imports.contactsOf('usr_adaeze')).toHaveLength(0);
    expect((await rows(adaeze, done.id))[0]!.contact).toBeNull();
  });

  it('invite: second consent, the count the seller saw, unsubscribe link, sent once, no real email', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { as, upload, consent, key, backend } = setup();
    const adaeze = await as(ADAEZE);
    const c = await consent(adaeze, 'customer_upload');
    const imp = await upload(adaeze, IMPORT_CSV_CUSTOMERS, { kind: 'customers', consentId: c.id });
    const done = await adaeze.confirmImport(imp.id, imp.version, key());
    const invite = await adaeze.getImportInvite(done.id);
    expect(invite).toMatchObject({
      status: 'not_sent',
      recipients: 5,
      from: 'Adaeze Prints (via Nexa)',
      result: null,
    });
    expect(invite.unsubscribeLine).toContain('Unsubscribe');
    expect(
      await code(
        adaeze.sendImportInvite(done.id, { consentId: c.id, expectedRecipients: 5 }, key()),
      ),
    ).toBe('CONSENT_REQUIRED');
    const emailConsent = await consent(adaeze, 'customer_email', done.id);
    expect(
      await code(
        adaeze.sendImportInvite(
          done.id,
          { consentId: emailConsent.id, expectedRecipients: 4 },
          key(),
        ),
      ),
    ).toBe('VERSION_CONFLICT');
    const sent = await adaeze.sendImportInvite(
      done.id,
      { consentId: emailConsent.id, expectedRecipients: 5 },
      key(),
    );
    expect(sent.status).toBe('sent');
    expect(sent.result).toMatchObject({ sent: 4, bounced: 1, unsubscribed: 0 });
    const emails = backend.imports.sentEmails();
    expect(emails).toHaveLength(5);
    expect(
      emails.every(
        (e) =>
          e.from === 'Adaeze Prints (via Nexa)' && /\/unsubscribe\/uns_/.test(e.unsubscribeUrl),
      ),
    ).toBe(true);
    expect(
      await code(
        adaeze.sendImportInvite(
          done.id,
          { consentId: emailConsent.id, expectedRecipients: 5 },
          key(),
        ),
      ),
    ).toBe('INVITE_ALREADY_SENT');
    // Unsubscribe (mock endpoint, D8): no sign-in, counted, and never emailed again.
    const token = emails[0]!.unsubscribeUrl.split('/').pop()!;
    const anon = createApiClient({ baseUrl: 'https://t', fetch: backend.fetch() });
    expect(await anon.unsubscribe(token)).toEqual({
      storeName: 'Adaeze Prints',
      message: 'You won’t get emails from Adaeze Prints again.',
    });
    expect((await adaeze.getImportInvite(done.id)).result!.unsubscribed).toBe(1);
    // Nothing reached the network.
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('unused contacts are deleted after 90 days', async () => {
    let now = Date.now();
    const flags = new Set(ALL);
    const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
    // Drive time through the imports mock only.
    (backend.imports as unknown as { now: () => number }).now = () => now;
    const fetch = backend.fetch();
    const anon = createApiClient({ baseUrl: 'https://t', fetch });
    const { challengeId } = await anon.requestOtp({ phone: ADAEZE, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    const api = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    const c = await api.recordImportConsent({
      purpose: 'customer_upload',
      textVersion: CONSENT_TEXT_VERSION,
      confirmed: true,
    });
    const bytes = utf8Bytes(IMPORT_CSV_CUSTOMERS);
    const t = await api.requestImportUpload({
      kind: 'customers',
      fileName: 'c.csv',
      contentType: 'text/csv',
      sizeBytes: bytes.length,
      consentId: c.id,
    });
    await backend.imports.receiveUpload(t.uploadId, bytes);
    const imp = await api.startImport(
      { kind: 'customers', uploadId: t.uploadId, consentId: c.id },
      'k-1-aaaaaaaa',
    );
    await api.confirmImport(imp.id, imp.version, 'k-2-aaaaaaaa');
    expect(backend.imports.contactsOf('usr_adaeze')).toHaveLength(5);
    now += 91 * 86_400_000;
    await api.listImports();
    expect(backend.imports.contactsOf('usr_adaeze')).toHaveLength(0);
  });
});

async function setupAdmin(backend: ReturnType<typeof createMockBackend>) {
  let token: string | null = null;
  const client = createAdminClient({
    baseUrl: 'https://t',
    fetch: backend.fetch(),
    getToken: () => token,
    onSessionEnded: () => {},
  });
  const { twoStepToken } = await client.signIn({ email: 'ola@nexahub.ng', password: 'nexa-admin' });
  token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
  return client;
}

describe('flags and admin (R2)', () => {
  it('everything is off by default; customers and invites have their own flags', async () => {
    const off = setup([]);
    const amaka = await off.as(AMAKA);
    expect(await code(amaka.listImportSources('products'))).toBe('IMPORTS_DISABLED');
    expect(await code(amaka.listImports())).toBe('IMPORTS_DISABLED');
    const products = setup(['imports']);
    const a2 = await products.as(AMAKA);
    expect((await a2.listImportSources('products')).data).toHaveLength(5);
    expect(await code(a2.listImportSources('customers'))).toBe('IMPORTS_DISABLED');
    expect(await code(a2.getImportConsentText('customer_upload'))).toBe('IMPORTS_DISABLED');
    const customers = setup(['imports', 'importCustomers']);
    const a3 = await customers.as(AMAKA);
    expect(await code(a3.getImportConsentText('customer_email'))).toBe('IMPORTS_DISABLED');
    // Buyers can't import.
    const chidi = await customers.as(CHIDI);
    expect(await code(chidi.listImports())).toBe('NOT_SELLER');
    // The panel lists all three flags, off.
    const backend = createMockBackend();
    const ola = await setupAdmin(backend);
    const flags = await ola.listFlags();
    const r2 = flags.data.filter((f) => f.module === 'R2');
    expect(r2.map((f) => [f.key, f.enabled])).toEqual([
      ['imports', false],
      ['importCustomers', false],
      ['importInvites', false],
    ]);
  });

  it('optional checklist item: only while imports is on, done once a product import finishes', async () => {
    const off = setup([]);
    const amakaOff = await off.as(AMAKA);
    const before = await amakaOff.getOnboarding();
    expect(before.checklist?.items.some((i) => i.id === 'import_products')).toBe(false);

    const { as, run } = setup();
    const amaka = await as(AMAKA);
    const item = async () =>
      (await amaka.getOnboarding()).checklist?.items.find((i) => i.id === 'import_products');
    expect(await item()).toMatchObject({ done: false, optional: true });
    const progress = (await amaka.getOnboarding()).checklist?.progressPercent;
    await run(amaka, IMPORT_CSV_FOREIGN);
    expect(await item()).toMatchObject({ done: true, optional: true });
    // Optional items never count towards progress.
    expect((await amaka.getOnboarding()).checklist?.progressPercent).toBe(progress);
  });

  it('support and super-admin list imports and cancel a stuck one, audited; others are refused', async () => {
    const { admin } = setup();
    const bisi = await admin('bisi@nexahub.ng');
    const page = await bisi.listImports({ status: 'running' });
    expect(page.data.map((i) => i.id)).toEqual(['imp_fx_stuck']);
    const stuck = await bisi.getImport('imp_fx_stuck');
    expect(stuck).toMatchObject({
      status: 'running',
      canCancel: true,
      store: { handle: 'kolacreates' },
    });
    expect(
      await code(
        bisi.cancelImport('imp_fx_stuck', { reason: 'short', expectedVersion: stuck.version }),
      ),
    ).toBe('REASON_REQUIRED');
    expect(
      await code(
        bisi.cancelImport('imp_fx_stuck', {
          reason: 'Stuck for five hours, seller asked.',
          expectedVersion: 1,
        }),
      ),
    ).toBe('STALE_VERSION');
    const done = await bisi.cancelImport('imp_fx_stuck', {
      reason: 'Stuck for five hours, seller asked.',
      expectedVersion: stuck.version,
    });
    expect(done.status).toBe('cancelled');
    const audit = await bisi.listAuditLog();
    expect(audit.data[0]).toMatchObject({
      action: 'import.cancel',
      target: { type: 'import', id: 'imp_fx_stuck' },
      reason: 'Stuck for five hours, seller asked.',
    });
    expect(
      await code(
        bisi.cancelImport('imp_fx_stuck', {
          reason: 'Stuck for five hours, seller asked.',
          expectedVersion: done.version,
        }),
      ),
    ).toBe('NOT_CANCELLABLE');
    const kemi = await admin('kemi@nexahub.ng');
    expect(await code(kemi.listImports())).toBe('FORBIDDEN_ROLE');
    const femi = await admin('femi@nexahub.ng');
    expect(await code(femi.getImport('imp_fx_done'))).toBe('FORBIDDEN_ROLE');
    const ola = await admin('ola@nexahub.ng');
    expect((await ola.listImports({ q: 'funmi' })).data.map((i) => i.id)).toEqual(['imp_fx_done']);
  });
});
