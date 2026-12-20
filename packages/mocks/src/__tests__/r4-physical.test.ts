import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient, type ApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R4 (proposed): physical listings, variants and stock. Stock is the server's truth; buyers
 * only see availability; the flag hides everything while it is off.
 */
const ADAEZE = '+2348031234567'; // has physical fixtures prd_p01…p06
const AMAKA = '+2348077770000'; // seller, no products, no delivery defaults
const CHIDI = '+2348055550000'; // buyer

function setup(on: string[] = ['physicalProducts']) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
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
  return { backend, anon, as, flags };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return { code: e.code, details: e.details };
    throw e;
  }
  return { code: 'OK', details: undefined };
}

/** Uploads one photo the way the app does: start, PUT the parts to "storage", complete. */
async function addPhoto(
  backend: ReturnType<typeof setup>['backend'],
  api: ApiClient,
  productId: string,
  fileName = 'photo.jpg',
) {
  const size = 300_000;
  const up = await api.startProductUpload(productId, {
    kind: 'photo',
    fileName,
    contentType: 'image/jpeg',
    sizeBytes: size,
  });
  const parts = [];
  for (const part of up.parts) {
    const r = await backend.products.receivePart(up.uploadId, part.partNumber, size);
    parts.push({ partNumber: part.partNumber, etag: r.etag! });
  }
  return api.completeProductUpload(productId, up.uploadId, parts);
}

describe('physical products behind the flag (R4)', () => {
  it('flag off: no physical type, nothing listed, creating one is refused', async () => {
    const { anon, as } = setup([]);
    const types = await anon.listProductTypes();
    expect(types.data.some((t) => t.kind === 'physical')).toBe(false);
    expect(await code(anon.getPublicProduct('adaezeprints', 'ankara-tote-bag'))).toMatchObject({
      code: 'NOT_FOUND',
    });
    const adaeze = await as(ADAEZE);
    expect(await code(adaeze.createProduct({ typeCode: 'H1' }))).toMatchObject({
      code: 'PHYSICAL_UNAVAILABLE',
    });
    expect(await code(adaeze.listInventory())).toMatchObject({ code: 'PHYSICAL_UNAVAILABLE' });
  });

  it('flag on: the type, the allowlist and what is not allowed come from the server', async () => {
    const { anon } = setup();
    expect((await anon.listProductTypes()).data.find((t) => t.code === 'H1')?.kind).toBe(
      'physical',
    );
    const cats = await anon.listPhysicalCategories();
    expect(cats.data).toHaveLength(11);
    expect(cats.data.map((c) => c.slug)).not.toContain('food');
    expect(cats.notAllowed.join(' ')).toMatch(/Food.*medicine.*Adult/is);
    expect((await anon.listDeliveryAreas()).data).toHaveLength(37);
  });
});

describe('what buyers see (R4-2, R4-5)', () => {
  it('variants: From the lowest price, Only N left at the threshold, sold out stays visible', async () => {
    const { anon } = setup();
    const dress = await anon.getPublicProduct('adaezeprints', 'adire-wrap-dress');
    expect(dress.kind).toBe('physical');
    expect(dress.priceFrom).toBe(true);
    expect(dress.price.amountKobo).toBe(1_800_000);
    const v = Object.fromEntries(dress.physical!.variants.map((x) => [x.label, x]));
    expect(v['M · Rust']!.availability).toEqual({
      state: 'low_stock',
      left: 2,
      label: 'Only 2 left',
    });
    expect(v['L · Indigo']!.availability.state).toBe('sold_out');
    expect(v['L · Indigo']!.price.amountKobo).toBe(1_950_000);
    // Never an exact count above the threshold.
    expect(v['M · Indigo']!.availability).toEqual({
      state: 'in_stock',
      left: null,
      label: 'In stock',
    });
    expect(dress.physical!.delivery.map((d) => d.label)).toContain(
      'Delivery in Lagos · ₦2,500 · 1–2 days',
    );
    const slippers = await anon.getPublicProduct('adaezeprints', 'leather-slippers-handmade');
    expect(slippers.availability?.label).toBe('Sold out');
    const tote = await anon.getPublicProduct('adaezeprints', 'ankara-tote-bag');
    expect(tote.availability).toEqual({ state: 'in_stock', left: null, label: 'In stock' });
    expect(tote.images).toHaveLength(3);
  });

  it('ordering is not built yet (R5)', async () => {
    const { anon, as } = setup();
    const tote = await anon.getPublicProduct('adaezeprints', 'ankara-tote-bag');
    const chidi = await as(CHIDI);
    expect(
      await code(
        chidi.createOrder(
          { productId: tote.id, expectedPrice: tote.price } as never,
          'physical-order-key-1',
        ),
      ),
    ).toMatchObject({ code: 'PHYSICAL_ORDERS_UNAVAILABLE' });
  });
});

describe('the listing flow (R4-6, R4-8)', () => {
  it('category allowlist, up to 5 photos, suggestions, delivery before publishing', async () => {
    const { backend, as } = setup();
    const amaka = await as(AMAKA);
    const draft = await amaka.createProduct({ typeCode: 'H1', title: '' });
    expect(draft.kind).toBe('physical');
    expect(draft.categorySlug).toBeNull();
    expect(draft.physical?.lowStockThreshold).toBe(3);
    expect(draft.physical?.delivery.options).toEqual([]);

    expect(await code(amaka.updateProduct(draft.id, { categorySlug: 'food' }))).toMatchObject({
      code: 'CATEGORY_NOT_ALLOWED',
    });
    expect(await code(amaka.updateProduct(draft.id, { categorySlug: 'education' }))).toMatchObject({
      code: 'CATEGORY_NOT_ALLOWED',
    });

    const first = await addPhoto(backend, amaka, draft.id, 'wig-front.jpg');
    for (let i = 0; i < 4; i++) await addPhoto(backend, amaka, draft.id);
    expect(await code(addPhoto(backend, amaka, draft.id))).toMatchObject({
      code: 'TOO_MANY_PHOTOS',
    });

    const s = await amaka.suggestFromPhoto(draft.id, first.id);
    expect(s).toMatchObject({ categorySlug: 'hair-wigs', confidence: 'high' });
    backend.physical.suggestionsDown = true;
    expect(await code(amaka.suggestFromPhoto(draft.id, first.id))).toMatchObject({
      code: 'SUGGESTION_UNAVAILABLE',
    });

    // Reorder: the cover follows the first photo; leaving one out removes it.
    const own = await amaka.getOwnProduct(draft.id);
    const ids = own.physical!.photos.map((p) => p.id);
    const arranged = await amaka.arrangeProductPhotos(draft.id, [ids[2]!, ids[0]!, ids[1]!]);
    expect(arranged.physical!.photos.map((p) => p.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect(arranged.coverAssetId).toBe(ids[2]);

    await amaka.updateProduct(draft.id, {
      title: s.title!,
      categorySlug: s.categorySlug!,
      price: { amountKobo: 4_500_000, currency: 'NGN' },
      physical: { stock: 4, sizeClass: 'small' },
    });
    expect(await code(amaka.publishProduct(draft.id, 'public'))).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    // Saving the store's usual options fills every product that uses them.
    await amaka.setDeliveryDefaults({
      options: [{ kind: 'pickup', areas: ['oyo'], fee: null, etaDays: null, note: null }],
    });
    const live = await amaka.publishProduct(draft.id, 'public');
    expect(live.state).toBe('live');
    expect(live.physical!.delivery.options[0]!.label).toBe('Pickup in Oyo · Free');
    expect(live.physical!.stock).toBe(4);
  });
});

describe('variants (R4-1, R4-7)', () => {
  it('limits, duplicates, the minimum price and the version guard', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const p = await adaeze.getOwnProduct('prd_p01');
    const version = p.physical!.version;
    const eleven = Array.from({ length: 11 }, (_, i) => `V${i}`);
    expect(
      await code(
        adaeze.setProductVariants(p.id, {
          expectedVersion: version,
          options: [{ name: 'Size', values: eleven }],
          variants: [],
        }),
      ),
    ).toMatchObject({ code: 'VARIANT_LIMIT' });
    expect(
      await code(
        adaeze.setProductVariants(p.id, {
          expectedVersion: version,
          options: [{ name: 'Size', values: ['S', 'M'] }],
          variants: [
            { options: { Size: 'S' }, price: null, stock: 1 },
            { options: { Size: 'S' }, price: null, stock: 2 },
          ],
        }),
      ),
    ).toMatchObject({ code: 'DUPLICATE_VARIANT' });
    expect(
      await code(
        adaeze.setProductVariants(p.id, {
          expectedVersion: version,
          options: [{ name: 'Size', values: ['S'] }],
          variants: [
            { options: { Size: 'S' }, price: { amountKobo: 5_000, currency: 'NGN' }, stock: 1 },
          ],
        }),
      ),
    ).toMatchObject({ code: 'PRICE_BELOW_MINIMUM' });

    const done = await adaeze.setProductVariants(p.id, {
      expectedVersion: version,
      options: [{ name: 'Colour', values: ['Blue', 'Gold'] }],
      variants: [
        { options: { Colour: 'Blue' }, price: null, stock: 3 },
        { options: { Colour: 'Gold' }, price: { amountKobo: 950_000, currency: 'NGN' }, stock: 0 },
      ],
    });
    expect(done.physical!.stock).toBeNull();
    expect(done.physical!.variants.map((v) => v.status)).toEqual(['low_stock', 'out_of_stock']);
    expect(
      await code(
        adaeze.setProductVariants(p.id, { expectedVersion: version, options: [], variants: [] }),
      ),
    ).toMatchObject({ code: 'STALE_VERSION' });
  });
});

describe('inventory: the server’s truth (R4-3, R4-4)', () => {
  it('counts, expectedStock, never below 0, idempotent, every change a movement', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const page = await adaeze.listInventory();
    // Unpublished products keep their stock; drafts are listed too.
    expect(page.data.find((i) => i.productId === 'prd_p06')).toMatchObject({
      stock: 4,
      published: false,
    });
    expect(page.counts.out).toBe(2); // slippers and L · Indigo
    expect(page.data[0]!.status).toBe('out_of_stock');
    const low = await adaeze.listInventory({ filter: 'low' });
    expect(low.data.every((i) => i.status === 'low_stock')).toBe(true);
    expect(low.data.length).toBe(page.counts.low);

    expect(
      await code(
        adaeze.adjustStock(
          'prd_p03',
          { mode: 'delta', quantity: 5, reason: 'restock', expectedStock: 9 },
          'a1',
        ),
      ),
    ).toMatchObject({ code: 'STOCK_CHANGED', details: { currentStock: 2 } });
    expect(
      await code(
        adaeze.adjustStock(
          'prd_p03',
          { mode: 'delta', quantity: -3, reason: 'damaged', expectedStock: 2 },
          'a2',
        ),
      ),
    ).toMatchObject({ code: 'STOCK_NEGATIVE' });

    const body = {
      mode: 'delta' as const,
      quantity: 5,
      reason: 'restock' as const,
      expectedStock: 2,
    };
    const once = await adaeze.adjustStock('prd_p03', body, 'a3');
    const again = await adaeze.adjustStock('prd_p03', body, 'a3');
    expect(once.item.stock).toBe(7);
    expect(again.item.stock).toBe(7); // the same answer, not 12
    expect(once.item.status).toBe('in_stock');

    const set = await adaeze.adjustStock(
      'var_p02_m_rust',
      {
        mode: 'set',
        quantity: 0,
        reason: 'sold_elsewhere',
        note: 'Sold at the market',
        expectedStock: 2,
      },
      'a4',
    );
    expect(set.item).toMatchObject({ stock: 0, status: 'out_of_stock', variantLabel: 'M · Rust' });
    const moves = await adaeze.listStockMovements('var_p02_m_rust');
    expect(moves.data[0]).toMatchObject({
      delta: -2,
      stockAfter: 0,
      reason: 'sold_elsewhere',
      by: 'You',
    });
  });
});

describe('stock alerts', () => {
  it('back in stock tells the buyers who asked; sold out and low stock tell the seller', async () => {
    const { anon, as } = setup();
    const chidi = await as(CHIDI);
    const adaeze = await as(ADAEZE);
    const slippers = await anon.getPublicProduct('adaezeprints', 'leather-slippers-handmade');
    const alert = await chidi.requestRestockAlert(slippers.id);
    expect(alert.active).toBe(true);
    expect(
      (await chidi.getPublicProduct('adaezeprints', slippers.slug)).physical?.restockAlert,
    ).toBe(true);

    await adaeze.adjustStock(
      'prd_p04',
      { mode: 'set', quantity: 6, reason: 'restock', expectedStock: 0 },
      'b1',
    );
    const chidiInbox = await chidi.listNotifications();
    expect(chidiInbox.data[0]).toMatchObject({
      event: 'back_in_stock',
      target: { type: 'product', id: `adaezeprints/${slippers.slug}` },
    });
    // Asked once, told once.
    expect(
      (await chidi.getPublicProduct('adaezeprints', slippers.slug)).physical?.restockAlert,
    ).toBe(false);

    await adaeze.adjustStock(
      'prd_p04',
      { mode: 'set', quantity: 2, reason: 'correction', expectedStock: 6 },
      'b2',
    );
    await adaeze.adjustStock(
      'prd_p04',
      { mode: 'set', quantity: 0, reason: 'sold_elsewhere', expectedStock: 2 },
      'b3',
    );
    const events = (await adaeze.listNotifications()).data.map((n) => n.event);
    expect(events.slice(0, 2)).toEqual(['out_of_stock', 'low_stock']);
  });
});

describe('overselling is impossible (spec R4 "Done when")', () => {
  it('100 buyers at once for 10 in stock: exactly 10 holds, stock ends at 0, never below', async () => {
    const { backend, as } = setup();
    const adaeze = await as(ADAEZE);
    await adaeze.adjustStock(
      'prd_p01',
      { mode: 'set', quantity: 10, reason: 'correction', expectedStock: 12 },
      'c1',
    );

    const attempts = await Promise.all(
      Array.from({ length: 100 }, (_, i) => backend.physical.reserve('prd_p01', null, 1, `r${i}`)),
    );
    const held = attempts.filter((a) => a.status === 200);
    expect(held).toHaveLength(10);
    expect(attempts.filter((a) => a.status === 409)).toHaveLength(90);

    // While held, buyers see it as sold out.
    const tote = await (await as(CHIDI)).getPublicProduct('adaezeprints', 'ankara-tote-bag');
    expect(tote.availability?.state).toBe('sold_out');

    // One payment fails: its unit comes back and one more buyer can hold it.
    await backend.physical.release((held[0]!.body as { ref: string }).ref);
    expect((await backend.physical.reserve('prd_p01', null, 1, 'late')).status).toBe(200);
    expect((await backend.physical.reserve('prd_p01', null, 1, 'later')).status).toBe(409);

    const refs = [...held.slice(1).map((h) => (h.body as { ref: string }).ref), 'late'];
    const commits = await Promise.all(refs.map((r) => backend.physical.commit(r)));
    expect(commits.every((c) => c.status === 200)).toBe(true);
    const row = (await adaeze.listInventory()).data.find((i) => i.id === 'prd_p01')!;
    expect(row.stock).toBe(0);
    expect(row.reserved).toBe(0);
  });

  it('holds run out after 15 minutes', async () => {
    let now = Date.parse('2026-12-20T10:00:00Z');
    const backend = createMockBackend({ flagOn: (f) => f === 'physicalProducts' });
    // A second physical mock on its own clock would also attach; use the product server's
    // reservation path through a short-lived instance instead.
    const { MockPhysicalServer } = await import('../physical/server');
    const { memoryPersistence } = await import('../persistence');
    const clocked = new MockPhysicalServer({
      auth: backend.auth,
      stores: backend.stores,
      products: backend.products,
      persistence: memoryPersistence(),
      now: () => now,
      flagOn: () => true,
    });
    expect((await clocked.reserve('prd_p03', null, 2, 'x')).status).toBe(200);
    expect((await clocked.reserve('prd_p03', null, 1, 'y')).status).toBe(409);
    now += 15 * 60_000 + 1;
    expect((await clocked.reserve('prd_p03', null, 1, 'z')).status).toBe(200);
    expect((await clocked.commit('x')).status).toBe(409);
  });
});

describe('search and Home (R4)', () => {
  it('physical only, in stock, delivery area; Home sections only with the flag', async () => {
    const { anon, flags } = setup();
    const physical = await anon.searchProducts({ productKind: 'physical' });
    expect(physical.data.length).toBeGreaterThan(0);
    expect(physical.data.every((p) => p.kind === 'physical')).toBe(true);
    const inStock = await anon.searchProducts({ productKind: 'physical', inStock: true });
    expect(inStock.data.map((p) => p.slug)).not.toContain('leather-slippers-handmade');
    const kano = await anon.searchProducts({ productKind: 'physical', deliveryArea: 'kano' });
    expect(kano.data.length).toBe(physical.data.length); // Adaeze delivers nationwide
    const digital = await anon.searchProducts({ q: 'adire', productKind: 'digital' });
    expect(digital.data.some((p) => p.kind === 'physical')).toBe(false);

    const home = await anon.getDiscoverHome();
    const newPhysical = home.sections.find((s) => s.type === 'physical_new');
    expect(newPhysical?.items.map((p) => ('slug' in p ? p.slug : ''))).not.toContain(
      'leather-slippers-handmade',
    );
    flags.delete('physicalProducts');
    const off = await anon.getDiscoverHome();
    expect(off.sections.some((s) => s.type.startsWith('physical'))).toBe(false);
    expect(await code(anon.searchProducts({ q: 'ankara tote' }))).toMatchObject({ code: 'OK' });
    expect(
      (await anon.searchProducts({ q: 'ankara tote' })).data.some((p) => p.kind === 'physical'),
    ).toBe(false);
  });
});
