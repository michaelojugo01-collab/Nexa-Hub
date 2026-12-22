import type { OrderAttribution, ShipmentEvent, TimelineEvent } from '@nexa/api-contract';

import { ATTRIBUTED_LABELS } from '../attribution/server';
import type { Entry } from '../earnings/server';
import type { OrderRecord } from '../orders/server';
import type { OrderRecordR5 } from '../physical/orders';
import type { PhysicalRecord, VariantRecord } from '../products/physical';
import {
  KEMI_DELIVERY,
  KEMI_PRODUCTS,
  KEMI_STORE,
  KEMI_STORE_NAME,
  KEMI_USER_ID,
  kemiHistory,
  variantLabelOf,
  type KemiOrder,
} from './kemi';
import type { AssetRecord, ProductRecord } from './products';

/**
 * R6: Kemi's generated history as each mock's own records (fixtures/kemi.ts). Every mock
 * builds from the SAME `kemiHistory()` orders, so R4, R5, F6, F7 and analytics agree.
 */

const iso = (ms: number) => new Date(ms).toISOString();
const ngn = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const PHOTO = (seed: string, i: number) => `https://picsum.photos/seed/${seed}-${i}/800/600`;
const HELD_PLACEHOLDER_MS = 3650 * 86_400_000;
const HELD_LABEL = 'Releases when the buyer confirms they got it.';

export const kemiProductById = (id: string) => KEMI_PRODUCTS.find((p) => p.id === id);

// ── R4: products with stock and movements ───────────────────────────────────

export function kemiProductRecords(now = Date.now()): ProductRecord[] {
  const h = kemiHistory(now);
  const created = h.anchor - 366 * 86_400_000;
  return KEMI_PRODUCTS.map((p) => {
    const photos: AssetRecord[] = [1, 2].map((i) => ({
      id: `ast_${p.id}_photo${i}`,
      kind: 'photo',
      fileName: `photo-${i}.jpg`,
      contentType: 'image/jpeg',
      sizeBytes: 380_000,
      createdAt: iso(created),
      completedAt: iso(created),
      status: 'ready',
      rejectionReason: null,
      pageCount: null,
      durationSeconds: null,
      storageUri: PHOTO(p.photo, i),
    }));
    const variants: VariantRecord[] = p.variants.map((x) => ({
      id: x.id,
      options: x.options,
      priceKobo: x.priceKobo,
      stock: h.stock.get(x.id) ?? 0,
    }));
    const sold = h.orders
      .filter((o) => o.paidAt !== null && o.refundedBecause !== 'declined')
      .reduce(
        (a, o) =>
          a + o.lines.filter((l) => l.productId === p.id).reduce((b, l) => b + l.quantity, 0),
        0,
      );
    const physical: PhysicalRecord = {
      photoIds: photos.map((x) => x.id),
      stock: p.variants.length ? 0 : (h.stock.get(p.id) ?? 0),
      lowStockThreshold: p.threshold,
      sizeClass: 'small',
      delivery: { useStoreDefaults: true, options: KEMI_DELIVERY },
      options: p.options,
      variants,
      version: 1,
      movements: (h.movements.get(p.id) ?? []).map((m) => ({ ...m })),
    };
    return {
      id: p.id,
      slug: p.slug,
      storeSlug: KEMI_STORE,
      typeCode: 'H1',
      contentMode: 'PHYSICAL',
      state: 'live',
      visibility: 'public',
      title: p.title,
      description: p.description,
      categorySlug: p.category,
      tags: p.tags,
      price: ngn(p.priceKobo),
      compareAtPrice: null,
      featured: false,
      coverUrl: photos[0]!.storageUri,
      coverAssetId: photos[0]!.id,
      mainAssetId: null,
      previewAssetId: null,
      previousMainAssetId: null,
      linkUrl: null,
      previewPages: 0,
      previewClipUrl: null,
      rightsDeclaredAt: null,
      salesCount: sold,
      assets: photos,
      publishedAt: iso(created),
      createdAt: iso(created - 86_400_000),
      updatedAt: iso(created),
      physical,
    } satisfies ProductRecord;
  });
}

// ── Attribution as the orders mock stores it ────────────────────────────────

export function kemiAttribution(
  o: KemiOrder,
  linkName: (id: string) => string | null,
): OrderAttribution {
  const source = o.attribution.source as OrderAttribution['source'];
  const name = o.attribution.trackingLinkId ? linkName(o.attribution.trackingLinkId) : null;
  return {
    source,
    label: name ? `Tracking link: ${name}` : ATTRIBUTED_LABELS[source],
    kind: o.attribution.kind,
    trackingLinkId: o.attribution.trackingLinkId,
    trackingLinkName: name,
  };
}

const lineTitle = (o: KemiOrder) => {
  const p = kemiProductById(o.lines[0]!.productId)!;
  return o.lines.length > 1 ? `${p.title} and ${o.lines.length - 1} more` : p.title;
};

// ── F6 orders ───────────────────────────────────────────────────────────────

export function kemiOrderRecords(now = Date.now()): OrderRecord[] {
  const h = kemiHistory(now);
  const linkName = (id: string) => h.links.find((l) => l.id === id)?.name ?? null;
  return h.orders.map((o) => {
    const p = kemiProductById(o.lines[0]!.productId)!;
    return {
      id: o.id,
      type: 'physical',
      userId: o.buyer.id,
      productId: p.id,
      item: {
        productId: p.id,
        slug: p.slug,
        title: lineTitle(o),
        typeName: 'Physical item',
        imageUrl: PHOTO(p.photo, 1),
        contentMode: 'PHYSICAL',
        store: { slug: KEMI_STORE, name: KEMI_STORE_NAME },
      },
      storeSlug: KEMI_STORE,
      priceKobo: o.totalKobo,
      feeKobo: o.feeKobo,
      sellerNetKobo: o.totalKobo - o.feeKobo,
      status: o.state,
      paymentIds: [],
      entitlementId: null,
      receiptNumber: o.paidAt ? `NXR-${o.number.slice(6)}` : null,
      createdAt: iso(o.createdAt),
      paidAt: o.paidAt === null ? null : iso(o.paidAt),
      fulfilledAt: null,
      idempotencyKey: `history-${o.id}`,
      requestFingerprint: `history-${o.id}`,
      attribution: kemiAttribution(o, linkName),
    } satisfies OrderRecord;
  });
}

// ── F7 entries ──────────────────────────────────────────────────────────────

export function kemiEntries(now = Date.now(), nextId: () => string): Entry[] {
  const h = kemiHistory(now);
  const out: Entry[] = [];
  for (const o of h.orders) {
    if (o.paidAt === null) continue;
    const settledAt = o.refundedAt ?? o.confirmedAt;
    const sale: Entry = {
      id: nextId(),
      sellerId: KEMI_USER_ID,
      type: 'sale',
      grossKobo: o.totalKobo,
      feeKobo: o.feeKobo,
      netKobo: o.totalKobo - o.feeKobo,
      createdAt: o.paidAt,
      availableAt: settledAt ?? o.paidAt + HELD_PLACEHOLDER_MS,
      ...(settledAt === null ? { heldUntilConfirmed: true, releaseLabel: HELD_LABEL } : {}),
      payoutId: null,
      order: { id: o.id, productId: o.lines[0]!.productId, productTitle: lineTitle(o) },
      buyerFirstName: o.buyer.firstName,
      buyerId: o.buyer.id,
      note: null,
    };
    out.push(sale);
    if (o.refundedAt !== null) {
      out.push({
        ...sale,
        id: nextId(),
        type: 'refund',
        grossKobo: -sale.grossKobo,
        feeKobo: -sale.feeKobo,
        netKobo: -sale.netKobo,
        createdAt: o.refundedAt,
        availableAt: o.refundedAt,
        heldUntilConfirmed: false,
        releaseLabel: null,
        note: 'Refunded to the buyer.',
      });
    }
  }
  return out;
}

// ── R5 order records ────────────────────────────────────────────────────────

export function kemiPhysicalRecords(now = Date.now()): OrderRecordR5[] {
  const h = kemiHistory(now);
  return h.orders.map((o) => {
    const timeline: TimelineEvent[] = [];
    const ev = (
      type: TimelineEvent['type'],
      actor: TimelineEvent['actor'],
      at: number,
      note: string | null = null,
    ) =>
      timeline.push({
        id: `tl_${o.id}_p${timeline.length + 1}`,
        at: iso(at),
        actor,
        type,
        note,
        evidence: [],
      });
    const shipment: ShipmentEvent[] = [];
    const ship = (
      type: ShipmentEvent['type'],
      at: number,
      label: string,
      source: ShipmentEvent['source'],
    ) =>
      shipment.push({
        id: `se_${o.id}_${shipment.length + 1}`,
        type,
        at: iso(at),
        label,
        note: null,
        source,
      });
    const courier = o.method === 'courier';
    if (o.paidAt === null && o.holdExpiresAt < h.anchor) {
      ev('reservation_expired', 'system', o.holdExpiresAt);
    }
    if (o.declinedAt !== null) {
      ev('order_declined', 'seller', o.declinedAt, 'Out of this size today.');
      ev('refunded', 'system', o.declinedAt);
    }
    if (o.acceptedAt !== null) ev('order_accepted', 'seller', o.acceptedAt);
    if (o.packedAt !== null) ev('packed', 'seller', o.packedAt);
    if (o.dispatchedAt !== null) {
      if (o.method === 'pickup') ev('ready_for_pickup', 'seller', o.dispatchedAt);
      else if (courier) {
        ev('dispatched', 'seller', o.dispatchedAt, 'Mock Express is delivering it.');
        ship('picked_up', o.dispatchedAt, 'Picked up by the courier', 'courier');
      } else ev('dispatched', 'seller', o.dispatchedAt, 'Kemi’s rider is delivering it.');
    }
    if (o.failedAttemptAt !== null) {
      ship(
        'failed_attempt',
        o.failedAttemptAt,
        'Delivery attempt failed',
        courier ? 'courier' : 'seller',
      );
      ev('tracking_update', 'system', o.failedAttemptAt, 'Delivery attempt failed');
    }
    if (o.deliveredAt !== null) {
      if (o.method === 'pickup') ev('picked_up', 'seller', o.deliveredAt);
      else {
        ship('delivered', o.deliveredAt, 'Delivered', courier ? 'courier' : 'seller');
        ev('delivered', courier ? 'system' : 'seller', o.deliveredAt);
      }
    }
    const r = o.ret;
    if (r) {
      if (r.approvedAt !== null) ev('return_approved', 'seller', r.approvedAt);
      if (r.declinedAt !== null)
        ev('return_declined', 'seller', r.declinedAt, 'The item was worn.');
      if (r.receivedAt !== null) ev('return_received', 'seller', r.receivedAt);
      if (r.refundedAt !== null) ev('refunded', 'system', r.refundedAt);
    }
    if (o.confirmedAt !== null) {
      if (o.method !== 'pickup') {
        ev(
          o.confirmedBy === 'auto' ? 'auto_confirmed' : 'confirmed_received',
          o.confirmedBy === 'auto' ? 'system' : 'buyer',
          o.confirmedAt,
        );
      }
      ev('funds_released', 'system', o.confirmedAt);
    }
    timeline.sort((a, b) => a.at.localeCompare(b.at));
    const address =
      o.method === 'pickup'
        ? null
        : {
            id: `adr_${o.buyer.id}`,
            name: o.buyer.fullName,
            phone: '+2348000000000',
            street: o.buyer.street,
            state: o.buyer.state,
            stateName: o.buyer.stateName,
            lga: o.buyer.lga,
            landmark: null,
            notes: null,
            isDefault: true,
            summary: `${o.buyer.street}, ${o.buyer.lga}, ${o.buyer.stateName}`,
          };
    return {
      orderId: o.id,
      number: o.number,
      userId: o.buyer.id,
      storeSlug: KEMI_STORE,
      storeName: KEMI_STORE_NAME,
      lines: o.lines.map((l) => {
        const p = kemiProductById(l.productId)!;
        return {
          productId: p.id,
          variantId: l.variantId,
          title: p.title,
          variantLabel: variantLabelOf(p, l.variantId),
          imageUrl: PHOTO(p.photo, 1),
          unitPrice: ngn(l.unitKobo),
          quantity: l.quantity,
          lineTotal: ngn(l.unitKobo * l.quantity),
          storeSlug: KEMI_STORE,
          productSlug: p.slug,
        };
      }),
      subtotalKobo: o.subtotalKobo,
      deliveryFeeKobo: o.deliveryFeeKobo,
      totalKobo: o.totalKobo,
      delivery: { method: o.method, label: o.deliveryLabel, etaLabel: o.etaLabel },
      address,
      pickup:
        o.method === 'pickup'
          ? { location: 'Kemi Threads, Lagos', hours: 'Surulere, Mon–Sat 10am–6pm.' }
          : null,
      holds: [],
      holdExpiresAt: o.holdExpiresAt,
      holdReleased: o.paidAt === null ? o.holdExpiresAt < h.anchor : true,
      state: o.state,
      paidAt: o.paidAt,
      acceptBy: o.acceptBy,
      reminderSent: false,
      acceptedAt: o.acceptedAt,
      packedAt: o.packedAt,
      dispatchedAt: o.dispatchedAt,
      deliveredAt: o.deliveredAt,
      confirmedAt: o.confirmedAt,
      autoConfirmAt: o.autoConfirmAt,
      dispatchMethod:
        o.dispatchedAt === null
          ? null
          : o.method === 'pickup'
            ? 'pickup'
            : courier
              ? 'courier'
              : 'self',
      rider:
        o.method === 'seller_delivery' && o.dispatchedAt !== null
          ? { name: 'Sola Ade', phone: '0802 000 1111' }
          : null,
      pickupCode: null,
      pickupTries: 0,
      shipment,
      timeline,
      release: o.release,
      refundedBecause: o.refundedBecause,
      whatsappUpdates: false,
      createdAt: o.createdAt,
      courierService: o.courierService,
      courier:
        courier && o.dispatchedAt !== null
          ? {
              providerKey: 'mock_express',
              name: 'Mock Express',
              service: o.courierService!,
              label: o.deliveryLabel,
              trackingNumber: `MX${o.number.slice(6)}`,
              bookedAt: o.dispatchedAt,
              step: 99,
            }
          : null,
      courierFailed: false,
      returnRec: r
        ? {
            id: `ret_${o.id}`,
            status: r.status,
            reason: r.reason,
            note: r.note,
            photoIds: [],
            instructions:
              r.approvedAt !== null ? 'Send it back with the same rider; we pay the fee.' : null,
            declineReason: r.declinedAt !== null ? 'The item was worn.' : null,
            refundKobo: r.refundedAt !== null ? o.totalKobo : null,
            createdAt: r.createdAt,
            respondBy: r.respondBy,
            declinedAt: r.declinedAt,
          }
        : null,
      stateBeforeReturn: r ? 'delivered' : null,
      problem: null,
      etaDaysMax: o.etaDaysMax,
      confirmedBy: o.confirmedBy,
      buyerFirstName: o.buyer.firstName,
    } satisfies OrderRecordR5;
  });
}
