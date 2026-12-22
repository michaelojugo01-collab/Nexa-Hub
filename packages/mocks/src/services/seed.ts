import type { ServiceAnswer } from '@nexa/api-contract';

import type { MockAuthServer } from '../auth/server';
import { MOCK_OTP_CODE } from '../fixtures';
import type { MockOrderServer } from '../orders/server';
import type { MockServiceServer } from './server';

/**
 * R9 sample service orders: Chidi buys Adaeze Prints' services, one order per stage, through
 * the real flow (checkout → pay → brief → deliver → approve), so every amount, escrow entry
 * and timeline event is the server's own. Needs `services` on. Used by Dev settings ("Add
 * sample service orders"), the screenshots, app tests and the notification samples. Running
 * it twice adds nothing (the fixed ids already exist).
 */

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';

export const SAMPLE_SERVICE_ORDER_IDS = [
  'ord_sv_brief',
  'ord_sv_working',
  'ord_sv_delivered',
  'ord_sv_revision',
  'ord_sv_released',
] as const;

type Servers = {
  auth: MockAuthServer;
  orders: MockOrderServer;
  services: MockServiceServer;
};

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

const LOGO_BRIEF: ServiceAnswer[] = [
  { questionId: 'rq_s01_1', text: 'Chidi’s Chops' },
  {
    questionId: 'rq_s01_2',
    text: 'Small chops and catering in Surulere. Something bold and friendly, easy to read on a phone.',
  },
  { questionId: 'rq_s01_3', choices: ['Bright'] },
];

export async function seedServiceOrders({ auth, orders, services: s }: Servers) {
  const existing = new Set((await s.devOrders()).map((o) => o.orderId));
  if (SAMPLE_SERVICE_ORDER_IDS.every((id) => existing.has(id))) return { added: 0 };
  const buyer = await tokenFor(auth, CHIDI);
  const seller = await tokenFor(auth, ADAEZE);
  let added = 0;

  async function buy(id: string, productId: string, packageId: string, priceKobo: number) {
    if (existing.has(id)) return false;
    must(
      await s.checkout(
        buyer,
        { productId, packageId, expectedPrice: { amountKobo: priceKobo, currency: 'NGN' } },
        `seed-service-order-${id}`.padEnd(16, '0'),
        {},
        id,
      ),
      `checkout ${id}`,
    );
    const payment = must<{ paymentId: string }>(
      await orders.pay(buyer, id, 'card', `seed-service-pay-${id}`.padEnd(16, '0')),
      `pay ${id}`,
    );
    await orders.simulateCheckout(payment.paymentId, 'card_success');
    added++;
    return true;
  }

  async function brief(id: string, answers: ServiceAnswer[]) {
    must(await s.saveRequirements(buyer, id, { answers, submit: true }), `brief ${id}`);
  }

  async function deliver(id: string, message: string, fileName: string | null, n = 1) {
    const fileIds: string[] = [];
    if (fileName) {
      const ticket = must<{ uploadId: string }>(
        await s.requestUpload(seller, {
          orderId: id,
          purpose: 'delivery',
          fileName,
          contentType: fileName.endsWith('.pdf') ? 'application/pdf' : 'application/zip',
          sizeBytes: 2_400_000,
        }),
        `upload ${id}`,
      );
      await s.receiveFile(ticket.uploadId, `mock://service-files/${ticket.uploadId}/${fileName}`);
      fileIds.push(ticket.uploadId);
    }
    must(
      await s.deliver(
        seller,
        id,
        { message, fileIds, links: [] },
        `seed-service-deliver-${id}-${n}`.padEnd(16, '0'),
      ),
      `deliver ${id}`,
    );
  }

  // Paid, waiting for the brief.
  await buy('ord_sv_brief', 'prd_s01', 'pkg_s01_2', 3_000_000);

  // Brief sent, the seller is working.
  if (await buy('ord_sv_working', 'prd_s02', 'pkg_s02_2', 1_500_000)) {
    const cv = must<{ uploadId: string }>(
      await s.requestUpload(buyer, {
        orderId: 'ord_sv_working',
        purpose: 'requirement',
        fileName: 'chidi-okafor-cv.pdf',
        contentType: 'application/pdf',
        sizeBytes: 240_000,
      }),
      'brief file',
    );
    await s.receiveFile(cv.uploadId, `mock://service-files/${cv.uploadId}/chidi-okafor-cv.pdf`);
    await brief('ord_sv_working', [
      { questionId: 'rq_s02_1', fileIds: [cv.uploadId] },
      { questionId: 'rq_s02_2', text: 'Junior accountant' },
    ]);
  }

  // Delivered, waiting for approval (72-hour timer running).
  if (await buy('ord_sv_delivered', 'prd_s01', 'pkg_s01_1', 1_500_000)) {
    await brief('ord_sv_delivered', LOGO_BRIEF);
    await deliver(
      'ord_sv_delivered',
      'Here’s your logo in PNG and JPG. Tell me if you’d like any changes.',
      'chidis-chops-logo.zip',
    );
  }

  // Delivered, then changes requested.
  if (await buy('ord_sv_revision', 'prd_s01', 'pkg_s01_3', 6_000_000)) {
    await brief('ord_sv_revision', LOGO_BRIEF);
    await deliver(
      'ord_sv_revision',
      'Three ideas attached. Which direction do you like best?',
      'logo-ideas.pdf',
    );
    must(
      await s.requestRevision(buyer, 'ord_sv_revision', {
        note: 'I like idea 2. Can you make the orange warmer and the letters bigger?',
      }),
      'revision',
    );
  }

  // Delivered and approved: the money is released.
  if (await buy('ord_sv_released', 'prd_s03', 'pkg_s03_1', 2_000_000)) {
    must(
      await s.addSellerNote(seller, 'ord_sv_released', {
        text: 'Thanks for booking! Does Thursday at 4 pm work for the call?',
      }),
      'note',
    );
    must(
      await s.addBuyerNote(buyer, 'ord_sv_released', { text: 'Thursday at 4 pm is perfect.' }),
      'note',
    );
    await deliver(
      'ord_sv_released',
      'Great call today. Your summary and three next steps are attached.',
      'call-summary.pdf',
    );
    must(await s.approve(buyer, 'ord_sv_released'), 'approve');
  }

  return { added };
}
