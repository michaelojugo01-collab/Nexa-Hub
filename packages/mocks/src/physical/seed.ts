import type { MockAuthServer } from '../auth/server';
import type { MockDisputeServer } from '../disputes/server';
import { MOCK_OTP_CODE } from '../fixtures';
import type { MockOrderServer } from '../orders/server';
import type { MockPhysicalOrderServer } from './orders';

/**
 * R5 sample orders: Chidi buys from Adaeze Prints, one order per stage, made through the
 * real flow (cart → quote → checkout → pay → the seller's actions), so every amount, stock
 * movement and earnings entry is the server's own. Needs `physicalOrders` on. Used by Dev
 * settings ("Add sample physical orders"), the screenshots and the notification samples.
 * Running it twice adds nothing (the fixed ids already exist).
 */

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';

export const SAMPLE_PHYSICAL_ORDER_IDS = [
  'ord_px_paid',
  'ord_px_packing',
  'ord_px_dispatched',
  'ord_px_delivered',
  'ord_px_confirmed',
] as const;

type Servers = {
  auth: MockAuthServer;
  orders: MockOrderServer;
  physicalOrders: MockPhysicalOrderServer;
  /** Part B: for the sample return's photo (F8's evidence uploads). */
  disputes?: MockDisputeServer;
};

/** R5 Part B samples: a packed courier order (needs `courierDelivery`) and a return. */
export const SAMPLE_PART_B_ORDER_IDS = ['ord_px_courier', 'ord_px_return'] as const;

async function tokenFor(auth: MockAuthServer, phone: string) {
  const flags = { smsDown: false, rateLimited: false };
  const otp = await auth.requestOtp({ phone, channel: 'sms' }, flags);
  if (otp.status !== 200) throw new Error(`seed: no code for ${phone}`);
  const challengeId = (otp.body as { challengeId: string }).challengeId;
  const session = await auth.verifyOtp(
    { challengeId, code: MOCK_OTP_CODE, deviceId: 'seed-device' },
    flags,
  );
  if (session.status !== 200) throw new Error(`seed: could not sign in ${phone}`);
  return `Bearer ${(session.body as { accessToken: string }).accessToken}`;
}

function must<T>(r: { status: number; body: unknown }, what: string): T {
  if (r.status >= 300) {
    throw new Error(`seed: ${what} failed (${r.status} ${JSON.stringify(r.body)})`);
  }
  return r.body as T;
}

export async function seedPhysicalOrders({ auth, orders, physicalOrders: p, disputes }: Servers) {
  const existing = new Set((await p.devOrders()).map((o) => o.id));
  const wanted = [...SAMPLE_PHYSICAL_ORDER_IDS, ...SAMPLE_PART_B_ORDER_IDS];
  if (wanted.every((id) => existing.has(id))) return { added: 0 };
  const buyer = await tokenFor(auth, CHIDI);
  const seller = await tokenFor(auth, ADAEZE);

  // Chidi's address (first one becomes the default).
  const addresses = must<{ data: { id: string }[] }>(await p.listAddresses(buyer), 'addresses');
  const addressId =
    addresses.data[0]?.id ??
    must<{ id: string }>(
      await p.createAddress(buyer, {
        name: 'Chidi Okafor',
        phone: CHIDI,
        street: '14 Adeola Odeku Street',
        state: 'lagos',
        lga: 'Eti-Osa',
        landmark: 'Opposite the bank',
        notes: null,
      }),
      'address',
    ).id;

  let n = 0;
  async function buy(
    id: string,
    productId: string,
    variantId: string | null,
    quantity: number,
    method: 'pickup' | 'seller_delivery' | 'courier',
  ) {
    if (existing.has(id)) return false;
    await p.clearCart(buyer);
    must(await p.addItem(buyer, { productId, variantId, quantity }), `add ${productId}`);
    const quotes = must<{
      cartVersion: number;
      data: { id: string; method: string; available: boolean }[];
    }>(await p.quote(buyer, { addressId: method === 'pickup' ? null : addressId }), 'quote');
    const q = quotes.data.find((x) => x.method === method && x.available);
    if (!q) return false; // a courier needs `courierDelivery` on
    must(
      await p.checkout(
        buyer,
        {
          cartVersion: quotes.cartVersion,
          quoteId: q.id,
          addressId: method === 'pickup' ? null : addressId,
        },
        `seed-physical-order-${id}-${n++}`.padEnd(16, '0'),
        {},
        id,
      ),
      `checkout ${id}`,
    );
    const payment = must<{ paymentId: string }>(
      await orders.pay(buyer, id, 'card', `seed-physical-pay-${id}`.padEnd(16, '0')),
      `pay ${id}`,
    );
    await orders.simulateCheckout(payment.paymentId, 'card_success');
    return true;
  }

  await buy('ord_px_paid', 'prd_p01', null, 1, 'seller_delivery');

  await buy('ord_px_packing', 'prd_p03', null, 1, 'pickup');
  if (!existing.has('ord_px_packing')) must(await p.accept(seller, 'ord_px_packing'), 'accept');

  await buy('ord_px_dispatched', 'prd_p01', null, 2, 'seller_delivery');
  if (!existing.has('ord_px_dispatched')) {
    must(await p.accept(seller, 'ord_px_dispatched'), 'accept');
    must(await p.pack(seller, 'ord_px_dispatched'), 'pack');
    must(
      await p.dispatch(seller, 'ord_px_dispatched', {
        method: 'self',
        rider: { name: 'Musa Bello', phone: '0802 555 1234' },
      }),
      'dispatch',
    );
    must(
      await p.addTracking(seller, 'ord_px_dispatched', { event: 'out_for_delivery', note: null }),
      'tracking',
    );
  }

  await buy('ord_px_delivered', 'prd_p02', 'var_p02_m_rust', 1, 'seller_delivery');
  if (!existing.has('ord_px_delivered')) {
    must(await p.accept(seller, 'ord_px_delivered'), 'accept');
    must(await p.pack(seller, 'ord_px_delivered'), 'pack');
    must(
      await p.dispatch(seller, 'ord_px_delivered', {
        method: 'self',
        rider: { name: 'Musa Bello', phone: '0802 555 1234' },
      }),
      'dispatch',
    );
    must(await p.markSaleDelivered(seller, 'ord_px_delivered'), 'delivered');
  }

  await buy('ord_px_confirmed', 'prd_p01', null, 1, 'seller_delivery');
  if (!existing.has('ord_px_confirmed')) {
    must(await p.accept(seller, 'ord_px_confirmed'), 'accept');
    must(await p.pack(seller, 'ord_px_confirmed'), 'pack');
    must(
      await p.dispatch(seller, 'ord_px_confirmed', {
        method: 'self',
        rider: { name: 'Musa Bello', phone: '0802 555 1234' },
      }),
      'dispatch',
    );
    must(await p.markSaleDelivered(seller, 'ord_px_confirmed'), 'delivered');
    must(await p.confirmReceived(buyer, 'ord_px_confirmed'), 'confirm');
  }

  // Part B: a courier order, packed and waiting for the seller to book it.
  if (await buy('ord_px_courier', 'prd_p01', null, 1, 'courier')) {
    must(await p.accept(seller, 'ord_px_courier'), 'accept');
    must(await p.pack(seller, 'ord_px_courier'), 'pack');
  }

  // Part B: delivered, then Chidi asks for a return with one photo (the seller has 48 hours).
  if (disputes && (await buy('ord_px_return', 'prd_p02', 'var_p02_m_rust', 1, 'seller_delivery'))) {
    must(await p.accept(seller, 'ord_px_return'), 'accept');
    must(await p.pack(seller, 'ord_px_return'), 'pack');
    must(
      await p.dispatch(seller, 'ord_px_return', {
        method: 'self',
        rider: { name: 'Musa Bello', phone: '0802 555 1234' },
      }),
      'dispatch',
    );
    must(await p.markSaleDelivered(seller, 'ord_px_return'), 'delivered');
    const ticket = must<{ uploadId: string }>(
      await disputes.requestEvidenceUpload(buyer, {
        contentType: 'image/jpeg',
        sizeBytes: 180_000,
      }),
      'photo upload',
    );
    await disputes.receiveEvidence(
      ticket.uploadId,
      'https://picsum.photos/seed/nexa-return-1/800/600',
    );
    must(
      await p.requestReturn(buyer, 'ord_px_return', {
        reason: 'not_as_described',
        note: 'I ordered medium but this fits like a small.',
        photoUploadIds: [ticket.uploadId],
      }),
      'return',
    );
  }

  const now = new Set((await p.devOrders()).map((o) => o.id));
  return { added: wanted.filter((id) => !existing.has(id) && now.has(id)).length };
}
