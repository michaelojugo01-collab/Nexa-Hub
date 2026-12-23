/**
 * Sample data for a local database, copied from the mock's fixtures so that the app looks the same
 * on both. Run by `pnpm api:reset`.
 *
 * Left out on purpose: ledger entries, earnings, holds, payouts, refunds, payments and campaign
 * budgets set aside. Only the real ledger may make those. An order here has the price and fee the
 * mock gave it, and no money behind it.
 */
import {
  campaignFixtures,
  CAMPUS_SEEDS,
  categories,
  chidiReviews,
  entitlementFixtures,
  fixtureFollows,
  fixtureUsers,
  FLAG_CATALOGUE,
  KEMI_USER_ID,
  kemiHistory,
  meHalima,
  meTolu,
  platformFeeKobo,
  productRecordsFresh,
  productTypes,
  profileFixtures,
  refundOrderFixtures,
  seedReviews,
  slugify,
  storeRecords,
  type CampaignRecord,
} from '@nexa/mocks/seed';

import { connect, id, lister } from './db';

const REVIEWS_EACH = 5; // of about 700: enough to see a page
const at = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString());
const now = Date.now();

async function main() {
  const db = await connect();
  const rows = lister();
  const add = rows.add;

  // ── People ────────────────────────────────────────────────────────────────
  const known = new Set<string>();
  let nextPhone = 0;
  const person = (
    userId: string,
    name: string,
    more: {
      phone?: string;
      email?: string | null;
      username?: string;
      bio?: string | null;
      interests?: string[];
      createdAt?: string;
    } = {},
  ) => {
    if (known.has(userId)) return;
    known.add(userId);
    const created_at = more.createdAt ?? at(now - 200 * 86_400_000);
    add('users', {
      id: id(userId),
      // Everyone without a mock login gets a number that can't exist.
      phone: more.phone ?? `+234000${String(++nextPhone).padStart(7, '0')}`,
      email: more.email ?? null,
      created_at,
    });
    add('profiles', {
      id: id(`profile ${userId}`),
      user_id: id(userId),
      username: more.username ?? `${slugify(name).replace(/-/g, '')}${nextPhone}`.slice(0, 30),
      display_name: name,
      bio: more.bio ?? null,
      interests: more.interests ?? [],
      created_at,
    });
    add('user_roles', { id: id(`buyer ${userId}`), user_id: id(userId), role: 'buyer' });
  };
  for (const u of [...fixtureUsers, meTolu, meHalima])
    person(u.id, u.displayName ?? u.username ?? 'Nexa user', {
      phone: u.phone ?? undefined,
      email: u.email,
      username: u.username ?? undefined,
      bio: u.bio,
      interests: u.interests,
      createdAt: u.createdAt,
    });
  for (const p of profileFixtures)
    person(p.id, p.displayName, { username: p.username, bio: p.bio, createdAt: p.createdAt });

  // ── Lists the server owns ─────────────────────────────────────────────────
  categories.forEach((c, sort) =>
    add('categories', { id: id(`category ${c.slug}`), slug: c.slug, name: c.name, sort }),
  );
  const categoryIds = new Set(categories.map((c) => c.slug));
  const category = (slug: string | null) => {
    if (!slug) return null;
    if (!categoryIds.has(slug)) {
      categoryIds.add(slug);
      const name = slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
      add('categories', { id: id(`category ${slug}`), slug, name, sort: categoryIds.size });
    }
    return id(`category ${slug}`);
  };
  const kindOf = (modes: readonly string[]) =>
    modes.includes('PHYSICAL') ? 'physical' : modes.includes('SERVICE') ? 'service' : 'digital';
  for (const { code, name, ...rules } of productTypes)
    add('product_types', { id: id(`type ${code}`), code, name, kind: kindOf(rules.modes), rules });
  for (const c of CAMPUS_SEEDS)
    add('campuses', { id: id(c.id), name: c.name, type: c.type, city: c.city, state: c.state });
  // Every switch starts off, as in the app. `campaigns` stays off until its reviews are done.
  for (const key of Object.keys(FLAG_CATALOGUE))
    add('feature_flags', { id: id(`flag ${key}`), key, enabled: false });

  // ── Stores ────────────────────────────────────────────────────────────────
  const ownerOf = new Map<string, string>();
  for (const s of storeRecords()) {
    person(s.ownerId, s.name);
    ownerOf.set(s.slug, s.ownerId);
    add('user_roles', { id: id(`seller ${s.slug}`), user_id: id(s.ownerId), role: 'seller' });
    add('stores', {
      id: id(`store ${s.slug}`),
      owner_id: id(s.ownerId),
      slug: s.slug,
      name: s.name,
      bio: s.bio,
      category_id: category(s.category?.slug ?? null),
      visibility: s.visibility,
      created_at: s.createdAt,
    });
  }
  for (const [userId, slugs] of Object.entries(fixtureFollows))
    for (const slug of slugs)
      if (known.has(userId) && ownerOf.has(slug))
        add('follows', {
          id: id(`follow ${userId} ${slug}`),
          user_id: id(userId),
          store_id: id(`store ${slug}`),
        });

  // ── Products ──────────────────────────────────────────────────────────────
  const products = new Map(productRecordsFresh().map((p) => [p.id, p]));
  const typeKind = new Map(productTypes.map((t) => [t.code, kindOf(t.modes)]));
  const variants = new Set<string>();
  for (const p of products.values()) {
    if (!ownerOf.has(p.storeSlug)) continue;
    add('products', {
      id: id(p.id),
      store_id: id(`store ${p.storeSlug}`),
      type_id: id(`type ${p.typeCode}`),
      category_id: category(p.categorySlug),
      kind: typeKind.get(p.typeCode)!,
      content_mode: p.contentMode,
      slug: p.slug,
      title: p.title,
      description: p.description,
      state: p.state,
      visibility: p.visibility,
      price_kobo: p.price?.amountKobo ?? null,
      published_at: p.publishedAt,
      created_at: p.createdAt,
    });
    p.assets.forEach((a, position) => {
      add('uploads', {
        id: id(`upload ${a.id}`),
        owner_id: id(ownerOf.get(p.storeSlug)!),
        purpose: `product_${a.kind}`,
        // The files themselves don't exist: the row only says where one would be.
        storage_key: `seed/${p.id}/${a.id}/${a.fileName}`,
        content_type: a.contentType,
        size_bytes: a.sizeBytes,
        status: a.status ?? 'processing',
      });
      add('product_assets', {
        id: id(a.id),
        product_id: id(p.id),
        upload_id: id(`upload ${a.id}`),
        kind: a.kind,
        position,
      });
    });
    if (p.physical) {
      const own = p.physical.variants;
      const all = own.length
        ? own
        : [{ id: p.id, options: {}, priceKobo: null, stock: p.physical.stock }];
      for (const v of all) {
        variants.add(v.id);
        add('product_variants', {
          id: id(`variant ${v.id}`),
          product_id: id(p.id),
          options: v.options,
          price_kobo: v.priceKobo,
        });
        add('inventory', {
          id: id(`stock ${v.id}`),
          variant_id: id(`variant ${v.id}`),
          on_hand: v.stock,
          low_threshold: p.physical.lowStockThreshold,
        });
      }
    }
    p.service?.packages.forEach((s, position) =>
      add('service_packages', {
        id: id(s.id),
        product_id: id(p.id),
        name: s.name,
        price_kobo: s.priceKobo,
        delivery_days: s.deliveryDays,
        revisions: s.revisions,
        includes: s.includes,
        is_retainer: s.retainer,
        position,
      }),
    );
  }

  // ── Orders ────────────────────────────────────────────────────────────────
  /** A finished digital purchase, with the access it gave. */
  const purchase = (
    orderId: string,
    buyerId: string,
    productId: string,
    paidAt: string,
    access: Record<string, unknown> = {},
  ) => {
    const product = products.get(productId);
    if (!product || !ownerOf.has(product.storeSlug)) return null;
    const price = product.price?.amountKobo ?? 0;
    const fee = platformFeeKobo(price);
    add('orders', {
      id: id(orderId),
      buyer_id: id(buyerId),
      seller_id: id(ownerOf.get(product.storeSlug)!),
      store_id: id(`store ${product.storeSlug}`),
      type: 'product',
      status: 'fulfilled',
      price_kobo: price,
      platform_fee_kobo: fee,
      seller_net_kobo: price - fee,
      paid_at: paidAt,
      created_at: paidAt,
    });
    add('order_items', {
      id: id(`item ${orderId}`),
      order_id: id(orderId),
      product_id: id(productId),
      unit_price_kobo: price,
      snapshot: { title: product.title, typeCode: product.typeCode },
      created_at: paidAt,
    });
    add('entitlements', {
      id: id(`access ${orderId}`),
      user_id: id(buyerId),
      product_id: id(productId),
      order_item_id: id(`item ${orderId}`),
      created_at: paidAt,
      ...access,
    });
    return product;
  };
  for (const o of refundOrderFixtures)
    if (known.has(o.userId) && ownerOf.get(products.get(o.productId)?.storeSlug ?? '') !== o.userId)
      purchase(o.orderId, o.userId, o.productId, at(now - o.paidAgoMs)!);
  for (const e of entitlementFixtures)
    if (known.has(e.userId))
      purchase(`order of ${e.id}`, e.userId, e.productId, new Date(e.purchasedAt).toISOString(), {
        downloads_used: e.downloadsUsed ?? 0,
        download_limit: e.downloadLimit ?? null,
        expires_at: e.expiresAt ?? null,
        revoked_at: e.revokedAt ?? null,
        status: e.revokedAt ? 'revoked' : 'active',
      });

  // Kemi's physical orders, in every state.
  for (const o of kemiHistory(now).orders) {
    if (
      o.lines.some((l) => !products.has(l.productId) || !variants.has(l.variantId ?? l.productId))
    )
      continue;
    person(o.buyer.id, o.buyer.fullName);
    // What a courier charges is in the mock's fee; here it has its own column.
    const fee = platformFeeKobo(o.subtotalKobo);
    const courier = o.method === 'courier' ? (o.deliveryFeeKobo ?? 0) : 0;
    const delivery = o.method === 'courier' ? 0 : (o.deliveryFeeKobo ?? 0);
    add('orders', {
      id: id(o.id),
      buyer_id: id(o.buyer.id),
      seller_id: id(KEMI_USER_ID),
      store_id: id('store kemithreads'),
      type: 'physical',
      status: o.state,
      price_kobo: o.subtotalKobo,
      platform_fee_kobo: fee,
      delivery_kobo: delivery,
      courier_kobo: courier,
      seller_net_kobo: o.subtotalKobo + delivery - fee,
      paid_at: at(o.paidAt),
      completed_at: at(o.confirmedAt),
      created_at: at(o.createdAt),
    });
    o.lines.forEach((l, i) =>
      add('order_items', {
        id: id(`item ${o.id} ${i}`),
        order_id: id(o.id),
        product_id: id(l.productId),
        variant_id: id(`variant ${l.variantId ?? l.productId}`),
        quantity: l.quantity,
        unit_price_kobo: l.unitKobo,
        snapshot: { title: products.get(l.productId)!.title },
        created_at: at(o.createdAt),
      }),
    );
  }

  // ── Reviews: each from somebody who bought it ─────────────────────────────
  const perProduct = new Map<string, number>();
  for (const r of [...chidiReviews(), ...seedReviews()]) {
    const count = perProduct.get(r.productId) ?? 0;
    if (count >= REVIEWS_EACH || rows.has('orders', id(r.orderId))) continue;
    person(r.userId, r.reviewerName);
    const written = now - r.agoMs;
    const product = purchase(r.orderId, r.userId, r.productId, at(written - 86_400_000)!);
    if (!product) continue;
    perProduct.set(r.productId, count + 1);
    add('reviews', {
      id: id(r.id),
      order_id: id(r.orderId),
      product_id: id(r.productId),
      store_id: id(`store ${product.storeSlug}`),
      author_id: id(r.userId),
      stars: r.rating,
      body: r.text,
      status: r.state ?? 'published',
      created_at: at(written),
    });
    if (r.reply)
      add('review_replies', {
        id: id(`reply ${r.id}`),
        review_id: id(r.id),
        body: r.reply.text,
        created_at: at(now - r.reply.agoMs),
      });
  }

  // ── Campaigns (R14) ───────────────────────────────────────────────────────
  // The mock adds the rest of a record itself; the fixtures only need these to start from.
  const blank = (campaignId: string, ownerId: string, input: CampaignRecord['input']) => {
    const start: Partial<CampaignRecord> = {
      id: campaignId,
      ownerId,
      ownerKind: 'seller',
      input,
      assets: [],
      state: 'draft',
      budgetKobo: 0,
      feeKobo: 0,
      spentKobo: 0,
      liveAt: null,
    };
    return start as CampaignRecord;
  };
  const r14 = campaignFixtures(now, blank);
  const nameless = (userId: string) => person(userId, userId.replace(/^usr_(fx_)?/, ''));
  for (const b of Object.values(r14.brands)) {
    nameless(b.userId);
    add('brand_accounts', {
      id: id(`brand ${b.userId}`),
      user_id: id(b.userId),
      name: b.name,
      cac_number: b.cacNumber,
      state: b.state,
      details: { website: b.website, about: b.about },
      created_at: at(b.appliedAt),
    });
  }
  const kobo = (m: { amountKobo: number } | null | undefined) => m?.amountKobo ?? null;
  for (const c of Object.values(r14.campaigns)) {
    const nexa = c.ownerKind === 'nexa';
    if (!nexa) nameless(c.ownerId);
    const { input: i } = c;
    add('campaigns', {
      id: id(c.id),
      owner_id: nexa ? null : id(c.ownerId),
      brand_id: r14.brands[c.ownerId] ? id(`brand ${c.ownerId}`) : null,
      is_nexa: nexa,
      type: i.type,
      state: c.state,
      title: i.title,
      brief: { ...i.brief, description: i.description, examples: i.examples },
      platforms: i.platforms,
      rate_kobo: kobo(i.ratePerThousand),
      fixed_fee_kobo: kobo(i.fixedFee),
      minimum_views: i.minimumViews ?? 0,
      max_per_submission_kobo: kobo(i.maxPerSubmission),
      max_per_creator_kobo: kobo(i.maxPerCreator),
      budget_kobo: kobo(i.budget),
      fee_kobo: c.feeKobo ?? null,
      eligibility: i.eligibility,
      starts_at: at(c.liveAt),
      ends_at: i.endsAt,
      created_at: at(c.createdAt),
    });
    c.assets.forEach((a, position) => {
      if (a.kind === 'link' && a.url)
        add('campaign_assets', {
          id: id(`${c.id} ${a.id}`),
          campaign_id: id(c.id),
          url: a.url,
          position,
        });
    });
  }
  for (const a of Object.values(r14.accounts)) {
    nameless(a.userId);
    add('social_accounts', {
      id: id(a.id),
      user_id: id(a.userId),
      platform: a.platform,
      handle: a.handle,
      status: a.status,
      followers: a.followers,
      verified_at: at(a.verifiedAt),
      created_at: at(a.createdAt),
    });
  }
  for (const s of Object.values(r14.submissions)) {
    if (!r14.accounts[s.accountId]) continue;
    add('submissions', {
      id: id(s.id),
      campaign_id: id(s.campaignId),
      user_id: id(s.userId),
      social_account_id: id(s.accountId),
      platform: s.platform,
      platform_post_id: s.urlKey,
      url: s.url,
      posted_at: at(s.postedAt),
      state: s.state,
      decide_by: at(s.decideBy),
      lock_at: at(s.locksAt),
      locked_views: s.finalViews ?? null,
      reject_reason: s.rejection?.reason ?? null,
      dispute_until: at(s.disputeBy),
      created_at: at(s.submittedAt),
    });
    for (const [i, e] of s.events.entries())
      add('submission_events', {
        id: id(`${s.id} event ${i}`),
        submission_id: id(s.id),
        actor: 'system',
        type: e.label,
        note: e.detail,
        created_at: at(e.at),
      });
  }

  const counts = await rows.save(db);
  await db.end();
  console.log(`Sample data: ${counts.map(([table, n]) => `${table} ${n}`).join(', ')}.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1); // an open connection would keep it waiting
});
