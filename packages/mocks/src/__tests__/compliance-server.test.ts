import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  type AdminClient,
  type ApiClient,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_ID_NUMBERS } from '../compliance/identity-verifier';
import { TIER0_PAYOUT_LIMIT_KOBO } from '../earnings/server';
import { MOCK_OTP_CODE } from '../fixtures';
import type { MockPersistence } from '../persistence';

const PHONES = {
  adaeze: '+2348031234567',
  chidi: '+2348055550000',
  amaka: '+2348077770000',
  tunde: '+2348066660000',
};
const REASON = 'Checked the vendor result against the payout account.';
const DOB = '1994-05-12';

/** Records everything any server saves, to prove no full ID number is ever stored. */
function spyPersistence() {
  const saved: string[] = [];
  const make = (): MockPersistence => {
    let value: string | null = null;
    return {
      load: async () => value,
      save: async (json) => {
        value = json;
        saved.push(json);
      },
      clear: async () => {
        value = null;
      },
    };
  };
  return { saved, make };
}

function setup() {
  const spy = spyPersistence();
  const backend = createMockBackend({
    persistence: () => spy.make(),
    // The referral terms and the For You consent are listed with their modules (U-10).
    flagOn: (f) => ['referrals', 'forYouFeed'].includes(f),
  });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string): Promise<ApiClient> {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'phone-1' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  async function admin(email: string): Promise<AdminClient> {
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
  return { backend, anon, user, admin, saved: spy.saved };
}

async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected the call to fail');
}

afterEach(() => {
  vi.useRealTimers();
});

describe('legal documents', () => {
  it('are public, versioned and marked draft', async () => {
    const { anon } = setup();
    const list = await anon.listLegalDocuments();
    expect(list.data.map((d) => d.id)).toEqual([
      'terms',
      'privacy',
      'seller_agreement',
      'prohibited_items',
      'referral_terms',
    ]);
    expect(list.data.every((d) => d.draft && d.version === 1 && d.acceptedVersion === null)).toBe(
      true,
    );
    const terms = await anon.getLegalDocument('terms');
    expect(terms.sections[0]!.paragraphs[0]).toMatch(/^PLACEHOLDER/);
  });

  it('a new version makes everyone accept again; an old version is refused', async () => {
    const { backend, user } = setup();
    const chidi = await user(PHONES.chidi);
    expect((await chidi.getRequiredLegal()).data).toEqual([]);

    await backend.compliance.publishNewVersion(['terms']);
    const required = (await chidi.getRequiredLegal()).data;
    expect(required).toHaveLength(1);
    expect(required[0]).toMatchObject({
      reason: 'new_version',
      document: { id: 'terms', version: 2, acceptedVersion: 1 },
    });
    expect(required[0]!.changeSummary).toBeTruthy();

    const stale = await failure(
      chidi.acceptLegalDocuments({
        acceptances: [{ documentId: 'terms', version: 1 }],
        appVersion: '1.4.0',
      }),
    );
    expect(stale.code).toBe('ACCEPTANCE_REQUIRED');
    expect(stale.details?.documents?.[0]).toMatchObject({ id: 'terms', version: 2 });

    const accepted = await chidi.acceptLegalDocuments({
      acceptances: [{ documentId: 'terms', version: 2 }],
      appVersion: '1.4.0',
    });
    expect(accepted.data[0]).toMatchObject({
      documentId: 'terms',
      version: 2,
      appVersion: '1.4.0',
      device: 'phone-1',
    });
    expect((await chidi.getRequiredLegal()).data).toEqual([]);
  });

  it('sellers also need the seller documents', async () => {
    const { backend, user } = setup();
    const adaeze = await user(PHONES.adaeze);
    await backend.compliance.publishNewVersion(['seller_agreement']);
    expect((await adaeze.getRequiredLegal()).data.map((r) => r.document.id)).toEqual([
      'seller_agreement',
    ]);
    // A buyer doesn't see seller documents.
    const chidi = await user(PHONES.chidi);
    expect((await chidi.getRequiredLegal()).data).toEqual([]);
  });
});

describe('consents', () => {
  it('are off by default and change one at a time', async () => {
    const { user } = setup();
    const chidi = await user(PHONES.chidi);
    const before = await chidi.getConsents();
    expect(before.data.map((c) => [c.key, c.granted])).toEqual([
      ['marketing', false],
      ['personalisation', false],
    ]);
    const after = await chidi.updateConsents({ consents: { marketing: true } });
    expect(after.data.find((c) => c.key === 'marketing')).toMatchObject({ granted: true });
    expect(after.data.find((c) => c.key === 'personalisation')!.granted).toBe(false);
    expect((await failure(chidi.updateConsents({ consents: {} }))).code).toBe('VALIDATION_ERROR');
  });
});

describe('verification tiers (server decides)', () => {
  it('Tier 0: ₦50,000 in total, with the server’s progress', async () => {
    const { user } = setup();
    const tunde = await user(PHONES.tunde);
    const v = await tunde.getVerification();
    expect(v).toMatchObject({
      tier: 0,
      limit: { amount: { amountKobo: TIER0_PAYOUT_LIMIT_KOBO }, period: 'total', reached: false },
      nextTier: { tier: 1 },
      tier1: { status: 'not_started', attemptsLeft: 3 },
      tier2: { status: 'unavailable' },
      liveness: { required: false, status: 'not_available' },
    });
    expect(v.limit!.progressPercent).toBe(0);
  });

  it('Adaeze is Tier 1 (₦5,000,000 a month) with Tier 2 documents in review', async () => {
    const { user } = setup();
    const v = await (await user(PHONES.adaeze)).getVerification();
    expect(v.tier).toBe(1);
    expect(v.limit).toMatchObject({ period: 'month', amount: { amountKobo: 500_000_000 } });
    expect(v.tier2.status).toBe('in_review');
    expect(v.tier1.maskedNumber).toMatch(/^•+\d{4}$/);
  });

  it('buyers can’t verify', async () => {
    const { user } = setup();
    expect((await failure((await user(PHONES.chidi)).getVerification())).code).toBe('NOT_SELLER');
  });

  it.each([
    [MOCK_ID_NUMBERS.nameMismatch, 422, 'KYC_NAME_MISMATCH'],
    [MOCK_ID_NUMBERS.dobMismatch, 422, 'KYC_DOB_MISMATCH'],
    [MOCK_ID_NUMBERS.invalid, 400, 'KYC_INVALID_NUMBER'],
    [MOCK_ID_NUMBERS.alreadyUsed, 409, 'KYC_ALREADY_USED'],
    [MOCK_ID_NUMBERS.vendorDown, 503, 'KYC_VENDOR_DOWN'],
  ])('%s → %s %s', async (number, status, code) => {
    const { backend, user } = setup();
    await backend.earnings.addTestAccount('usr_tunde', 'TUNDE BAKARE');
    const tunde = await user(PHONES.tunde);
    const e = await failure(
      tunde.startTier1Verification({ idType: 'bvn', number, dateOfBirth: DOB }),
    );
    expect([e.status, e.code]).toEqual([status, code]);
    if (code === 'KYC_NAME_MISMATCH') expect(e.message).toContain('TUNDE BAKARE');
    // A vendor outage is not the seller's fault: it doesn't use an attempt.
    const left = (await tunde.getVerification()).tier1.attemptsLeft;
    expect(left).toBe(code === 'KYC_VENDOR_DOWN' ? 3 : 2);
    expect((await tunde.getVerification()).tier).toBe(0);
  });

  it('3 failed attempts a day, then KYC_ATTEMPTS_EXCEEDED with a retry time', async () => {
    const { user } = setup();
    const tunde = await user(PHONES.tunde);
    const attempt = () =>
      failure(
        tunde.startTier1Verification({
          idType: 'nin',
          number: MOCK_ID_NUMBERS.invalid,
          dateOfBirth: DOB,
        }),
      );
    expect((await attempt()).message).toContain('2 attempts left today');
    expect((await attempt()).message).toContain('1 attempt left today');
    const third = await attempt();
    expect(third.message).toContain('No attempts left today');
    const fourth = await attempt();
    expect(fourth.code).toBe('KYC_ATTEMPTS_EXCEEDED');
    expect(fourth.status).toBe(429);
    expect(Date.parse(fourth.details!.retryAt!)).toBeGreaterThan(Date.now());
    const v = await tunde.getVerification();
    expect(v.tier1.attemptsLeft).toBe(0);
    expect(v.tier1.retryAt).toBe(fourth.details!.retryAt);
  });

  it('verified: Tier 1, the number only masked, never saved in full', async () => {
    const { user, saved } = setup();
    const tunde = await user(PHONES.tunde);
    const v = await tunde.startTier1Verification({
      idType: 'bvn',
      number: MOCK_ID_NUMBERS.verified,
      dateOfBirth: DOB,
    });
    expect(v).toMatchObject({
      tier: 1,
      tier1: { status: 'verified', idType: 'bvn', maskedNumber: '•••••••0001' },
      limit: { period: 'month' },
      nextTier: { tier: 2 },
    });
    expect(JSON.stringify(v)).not.toContain(MOCK_ID_NUMBERS.verified);
    expect(v.history[0]).toMatchObject({ type: 'tier1_verified', tier: 1 });
    expect(saved.join('\n')).not.toContain(MOCK_ID_NUMBERS.verified);
    expect(saved.join('\n')).not.toContain(DOB);
  });

  it('Tier 0 holds back what is over ₦50,000; after verifying, the next run includes it', async () => {
    const { backend, user } = setup();
    const { earnings } = backend;
    await earnings.addTestAccount('usr_tunde', 'TUNDE BAKARE');
    for (let i = 0; i < 3; i++) await earnings.addTestSale('usr_tunde', 3_000_000); // ₦30,000
    await earnings.advanceDays(4);
    const tunde = await user(PHONES.tunde);

    const first = await earnings.runPayout('usr_tunde', 'paid');
    expect(first.payout!.amount.amountKobo).toBeLessThanOrEqual(TIER0_PAYOUT_LIMIT_KOBO);
    const held = await tunde.getEarningsSummary();
    expect(held.noPayoutReason).toBe('tier_limit');
    expect(held.available.amountKobo).toBeGreaterThan(0);
    expect((await earnings.runPayout('usr_tunde', 'paid')).reason).toBe('tier_limit');
    expect((await tunde.getVerification()).limit!.progressPercent).toBeGreaterThan(0);

    await tunde.startTier1Verification({
      idType: 'nin',
      number: MOCK_ID_NUMBERS.verified,
      dateOfBirth: DOB,
    });
    const next = await earnings.runPayout('usr_tunde', 'paid');
    expect(next.payout!.amount.amountKobo).toBe(held.available.amountKobo);
    expect((await tunde.getEarningsSummary()).available.amountKobo).toBe(0);
  });

  it('Tier 1 is limited per calendar month', async () => {
    const { backend, user } = setup();
    const { earnings } = backend;
    await earnings.addTestAccount('usr_amaka', 'AMAKA OBI');
    const amaka = await user(PHONES.amaka);
    await amaka.startTier1Verification({
      idType: 'bvn',
      number: MOCK_ID_NUMBERS.verified,
      dateOfBirth: DOB,
    });
    for (let i = 0; i < 4; i++) await earnings.addTestSale('usr_amaka', 200_000_000); // ₦2M each
    await earnings.advanceDays(4);
    const run = await earnings.runPayout('usr_amaka', 'paid');
    expect(run.payout!.amount.amountKobo).toBeLessThanOrEqual(500_000_000);
    const v = await amaka.getVerification();
    expect(v.limit!.used.amountKobo).toBe(run.payout!.amount.amountKobo);
    expect((await amaka.getEarningsSummary()).noPayoutReason).toBe('tier_limit');
  });
});

describe('Tier 2 documents and the admin KYC queue', () => {
  async function upload(
    client: ApiClient,
    backend: ReturnType<typeof setup>['backend'],
    kind: 'government_id' | 'proof_of_address',
  ) {
    const ticket = await client.requestVerificationUpload({
      kind,
      contentType: 'image/jpeg',
      sizeBytes: 200_000,
    });
    expect(backend.compliance.receiveUpload(ticket.uploadId, `file:///${kind}.jpg`)).toBe(true);
    return client.attachVerificationDocument({
      kind,
      uploadId: ticket.uploadId,
      fileName: `${kind}.jpg`,
    });
  }

  it('documents → review → a finance admin approves → Tier 2, no Nexa limit', async () => {
    const { backend, user, admin } = setup();
    const amaka = await user(PHONES.amaka);
    // Tier 1 first.
    expect(
      (
        await failure(
          amaka.requestVerificationUpload({
            kind: 'government_id',
            contentType: 'image/gif' as 'image/png',
            sizeBytes: 1,
          }),
        )
      ).code,
    ).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(
      (
        await failure(
          amaka.requestVerificationUpload({
            kind: 'government_id',
            contentType: 'application/pdf',
            sizeBytes: 11 * 1024 * 1024,
          }),
        )
      ).code,
    ).toBe('FILE_TOO_LARGE');
    await amaka.startTier1Verification({
      idType: 'bvn',
      number: MOCK_ID_NUMBERS.verified,
      dateOfBirth: DOB,
    });
    expect((await failure(amaka.submitTier2Verification())).code).toBe('INVALID_STATE');
    await upload(amaka, backend, 'government_id');
    const collecting = await upload(amaka, backend, 'proof_of_address');
    expect(collecting.tier2.status).toBe('collecting');
    const submitted = await amaka.submitTier2Verification();
    expect(submitted.tier2.status).toBe('in_review');
    expect(submitted.tier2.documents.find((d) => d.kind === 'cac_certificate')).toMatchObject({
      optional: true,
      status: 'missing',
    });

    const femi = await admin('femi@nexahub.ng');
    const queue = await femi.listKyc({ status: 'pending' });
    const kase = queue.data.find((k) => k.user.userId === 'usr_amaka')!;
    expect(kase).toMatchObject({ kind: 'tier2', can: { decide: true, reveal: false } });
    expect(kase.documents).toHaveLength(2);

    const link = await femi.kycDocumentUrl(kase.id, kase.documents[0]!.id, { reason: REASON });
    expect(Date.parse(link.expiresAt) - Date.now()).toBeLessThanOrEqual(5 * 60_000);
    await femi.approveKyc(kase.id, { reason: REASON, expectedVersion: kase.version });

    const v = await amaka.getVerification();
    expect(v).toMatchObject({
      tier: 2,
      limit: null,
      nextTier: null,
      tier2: { status: 'approved' },
    });
    const log = await femi.listAuditLog({});
    expect(log.data.map((a) => a.action)).toEqual(
      expect.arrayContaining(['kyc.document_open', 'kyc.approve']),
    );
  });

  it('a rejection reaches the seller with the note; documents can be sent again', async () => {
    const { user, admin } = setup();
    const ola = await admin('ola@nexahub.ng');
    const kase = (await ola.listKyc({})).data.find((k) => k.id === 'kyc_fx_adaeze_t2')!;
    await ola.rejectKyc(kase.id, {
      reason: REASON,
      sellerNote: 'The bill is older than three months. Upload a newer one.',
      expectedVersion: kase.version,
    });
    const adaeze = await user(PHONES.adaeze);
    const v = await adaeze.getVerification();
    expect(v.tier).toBe(1);
    expect(v.tier2).toMatchObject({
      status: 'rejected',
      note: 'The bill is older than three months. Upload a newer one.',
    });
    expect(v.tier2.documents.find((d) => d.kind === 'proof_of_address')!.status).toBe('rejected');
    // Deciding again is refused.
    expect(
      (
        await failure(
          ola.approveKyc(kase.id, { reason: REASON, expectedVersion: kase.version + 1 }),
        )
      ).code,
    ).toBe('ALREADY_DECIDED');
  });

  it('manual review: the reveal is audited without the number; approving makes Tier 1', async () => {
    const { user, admin } = setup();
    const tunde = await user(PHONES.tunde);
    const v = await tunde.startTier1Verification({
      idType: 'nin',
      number: MOCK_ID_NUMBERS.manualReview,
      dateOfBirth: DOB,
    });
    expect(v.tier1).toMatchObject({ status: 'manual_review', reviewEta: expect.any(String) });
    expect(v.tier).toBe(0);
    expect(
      (
        await failure(
          tunde.startTier1Verification({
            idType: 'nin',
            number: MOCK_ID_NUMBERS.verified,
            dateOfBirth: DOB,
          }),
        )
      ).code,
    ).toBe('INVALID_STATE');

    const femi = await admin('femi@nexahub.ng');
    const kase = (await femi.listKyc({ kind: 'tier1_manual' })).data[0]!;
    expect(kase).toMatchObject({
      maskedNumber: '•••••••0007',
      dateOfBirth: DOB,
      vendorName: 'Mock vendor',
      can: { reveal: true },
    });
    expect(JSON.stringify(kase)).not.toContain(MOCK_ID_NUMBERS.manualReview);
    expect((await failure(femi.revealKycNumber(kase.id, { reason: 'short' }))).code).toBe(
      'REASON_REQUIRED',
    );
    const revealed = await femi.revealKycNumber(kase.id, { reason: REASON });
    expect(revealed).toMatchObject({ field: 'id_number', value: MOCK_ID_NUMBERS.manualReview });
    expect(Date.parse(revealed.expiresAt) - Date.now()).toBeLessThanOrEqual(60_000);
    const log = await femi.listAuditLog({ action: 'kyc.reveal' });
    expect(log.data[0]).toMatchObject({ reason: REASON, after: { field: 'id_number' } });
    expect(JSON.stringify(log)).not.toContain(MOCK_ID_NUMBERS.manualReview);

    await femi.approveKyc(kase.id, { reason: REASON, expectedVersion: kase.version });
    expect((await tunde.getVerification()).tier).toBe(1);
  });

  it('only finance and super-admins can see or decide KYC', async () => {
    const { admin } = setup();
    for (const email of ['bisi@nexahub.ng', 'kemi@nexahub.ng']) {
      expect((await failure((await admin(email)).listKyc({}))).code).toBe('FORBIDDEN_ROLE');
    }
    const me = await (await admin('femi@nexahub.ng')).getMe();
    expect(me.sections).toContain('kyc');
    expect(me.permissions).toEqual(
      expect.arrayContaining(['kyc.view', 'kyc.decide', 'kyc.reveal']),
    );
  });

  it('the user detail page shows tier history, acceptances and consents', async () => {
    const { admin } = setup();
    const detail = await (await admin('ola@nexahub.ng')).getUser('usr_adaeze');
    expect(detail.compliance.tier).toBe(1);
    expect(detail.compliance.tierHistory.length).toBeGreaterThan(0);
    expect(detail.compliance.acceptances.map((a) => a.documentId)).toEqual(
      expect.arrayContaining(['terms', 'privacy', 'seller_agreement', 'prohibited_items']),
    );
    expect(detail.compliance.consents).toHaveLength(2);
  });
});

describe('data rights', () => {
  it('export: pending → ready (link) → expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { user } = setup();
    const chidi = await user(PHONES.chidi);
    expect((await chidi.getDataExport()).status).toBe('none');
    expect((await chidi.requestDataExport()).status).toBe('pending');
    expect((await failure(chidi.requestDataExport())).code).toBe('EXPORT_IN_PROGRESS');
    vi.advanceTimersByTime(5_000);
    const ready = await chidi.getDataExport();
    expect(ready).toMatchObject({ status: 'ready', url: expect.stringContaining('https://') });
    vi.advanceTimersByTime(15 * 60_000);
    // The access token expired too (15 minutes): sign in again.
    const later = await user(PHONES.chidi);
    expect(await later.getDataExport()).toMatchObject({ status: 'expired', url: null });
    expect((await later.requestDataExport()).status).toBe('pending');
  });

  it('deletion facts: blockers from the server; nothing to cancel', async () => {
    const { user } = setup();
    const adaeze = await user(PHONES.adaeze);
    const info = await adaeze.getDeletion();
    expect(info.waitingPeriodDays).toBe(30);
    expect(info.blockers.map((b) => b.reason)).toContain('unpaid_earnings');
    expect(info.scheduled).toBeNull();
    const amaka = await user(PHONES.amaka);
    expect((await amaka.getDeletion()).blockers).toEqual([]);
    expect((await failure(amaka.cancelDeletion())).code).toBe('INVALID_STATE');
  });

  it('deletion: blockers first, then the OTP step-up; signing in again does not cancel', async () => {
    const { user } = setup();
    const stepUp = async (c: ApiClient) => {
      const { challengeId } = await c.requestStepUpOtp('sms');
      return (await c.verifyStepUpOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'phone-1' }))
        .stepUpToken;
    };
    const adaeze = await user(PHONES.adaeze);
    const blocked = await failure(adaeze.deleteMe(await stepUp(adaeze)));
    expect(blocked.code).toBe('DELETION_BLOCKED');
    expect(
      (blocked.details as { blockers: { reason: string }[] }).blockers.map((b) => b.reason),
    ).toContain('unpaid_earnings');

    const amaka = await user(PHONES.amaka);
    expect((await failure(amaka.deleteMe())).code).toBe('STEP_UP_REQUIRED');
    expect((await failure(amaka.deleteMe('made-up'))).code).toBe('STEP_UP_REQUIRED');
    const scheduled = await amaka.deleteMe(await stepUp(amaka));
    expect(Date.parse(scheduled.deletesAt) - Date.parse(scheduled.deactivatedAt)).toBe(
      30 * 86_400_000,
    );

    const again = await user(PHONES.amaka);
    expect((await again.getDeletion()).scheduled).toMatchObject({
      deletesAt: scheduled.deletesAt,
    });
    expect((await again.getMe()).deletesAt).toBe(scheduled.deletesAt);
    expect((await again.cancelDeletion()).deletesAt ?? null).toBeNull();
    expect((await again.getDeletion()).scheduled).toBeNull();
  });
});
