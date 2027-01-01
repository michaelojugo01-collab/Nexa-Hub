import type {
  AdminActor,
  AdminUserCompliance,
  Consent,
  ConsentKey,
  ConsentList,
  DeletionBlocker,
  DeletionInfo,
  KycCase,
  KycCaseKind,
  LegalAcceptance,
  LegalAcceptanceItem,
  LegalDocument,
  LegalDocumentId,
  LegalDocumentList,
  LegalDocumentSummary,
  LegalRequired,
  LegalRequirement,
  Me,
  UploadTicket,
  Verification,
  VerificationDocument,
  VerificationDocumentKind,
  VerificationDocumentStatus,
  VerificationEvent,
  VerificationTier,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { FINAL_DISPUTE_STATUSES, type MockDisputeServer } from '../disputes/server';
import { lagosDayStart, payoutLimitFor, type MockEarningsServer } from '../earnings/server';
import { fixtureUsers } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';
import { MOCK_ID_NUMBERS, MockIdentityVerifier, type IdentityVerifier } from './identity-verifier';
import {
  ACCOUNT_DOCUMENTS,
  LEGAL_TITLES,
  LEGAL_V1,
  SELLER_DOCUMENTS,
  nextVersion,
  type LegalVersion,
  CAMPAIGN_DOCUMENTS,
  ORGANISER_DOCUMENTS,
  TICKET_DOCUMENTS,
} from './legal-documents';

/**
 * F13 (all PROPOSED): legal documents and acceptances, optional consents, identity
 * verification tiers (through one IdentityVerifier), the account-deletion facts and the
 * admin KYC queue. The server decides every tier, limit, result and required document.
 *
 * BVN/NIN: only a keyed hash (for "already used") and the masked number are kept in the
 * saved state. The full number and date of birth of a manual-review case live in memory only
 * (`sealed`, standing in for the real server's encrypted store) so an admin can reveal them;
 * nothing in this server ever logs them.
 */

/** Default, not final (docs/decisions.md 2026-12-03, F13). */
export const KYC_MAX_FAILED_ATTEMPTS_PER_DAY = 3;
export const KYC_REVIEW_ETA = 'Usually within 24 hours';
export const VERIFICATION_DOC_MAX_BYTES = 10 * 1024 * 1024;
export const DATA_DELETION_WAITING_DAYS = 30;

const DAY = 86_400_000;

const err = (
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResult<never> => ({ status, body: { code, message, ...(details ? { details } : {}) } });
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;

type AcceptanceRecord = {
  documentId: LegalDocumentId;
  version: number;
  acceptedAt: string;
  appVersion: string | null;
  device: string | null;
};

type DocRecord = {
  id: string;
  status: VerificationDocumentStatus;
  fileName: string | null;
  contentType: string;
  uploadId: string;
  rejectionReason: string | null;
  updatedAt: string;
};

type VerificationState = {
  tier: VerificationTier;
  tier1: {
    status: Verification['tier1']['status'];
    idType: 'bvn' | 'nin' | null;
    maskedNumber: string | null;
    message: string | null;
    /**
     * R8: whether the verified date of birth shows 18 or over. Only this yes/no is kept, never
     * the date itself.
     */
    adult?: boolean;
  };
  /** When each counted failure happened (ms), for the daily limit. */
  failures: number[];
  tier2: {
    status: 'not_started' | 'collecting' | 'in_review' | 'approved' | 'rejected';
    note: string | null;
  };
  documents: Partial<Record<VerificationDocumentKind, DocRecord>>;
  history: VerificationEvent[];
};

type KycRecord = {
  id: string;
  kind: KycCaseKind;
  status: KycCase['status'];
  userId: string;
  tierBefore: VerificationTier;
  idType: 'bvn' | 'nin' | null;
  maskedNumber: string | null;
  numberKey: string | null;
  nameOnRecord: string | null;
  vendorName: string | null;
  vendorResult: string | null;
  documentKinds: VerificationDocumentKind[];
  decision: KycCase['decision'];
  createdAt: string;
  version: number;
};

type Db = {
  legal: Record<LegalDocumentId, LegalVersion[]>;
  acceptances: Record<string, AcceptanceRecord[]>;
  consents: Record<string, Partial<Record<ConsentKey, { granted: boolean; updatedAt: string }>>>;
  verification: Record<string, VerificationState>;
  /** Keyed hash of (type, number) → the account it is linked to. */
  usedNumbers: Record<string, string>;
  kyc: KycRecord[];
  seq: number;
};

export type MockComplianceServerOptions = {
  auth: MockAuthServer;
  orders?: MockOrderServer;
  earnings?: MockEarningsServer;
  disputes?: MockDisputeServer;
  /** The store's Verified badge follows the tier (Tier 1 or above). */
  stores?: MockStoreServer;
  persistence: MockPersistence;
  verifier?: IdentityVerifier;
  now?: () => number;
};

export const CONSENT_TEXT: Record<ConsentKey, { title: string; description: string }> = {
  marketing: {
    title: 'Offers and news',
    description:
      'Occasional messages about new features, offers and featured stores. Off by default. We never sell your data.',
  },
  personalisation: {
    title: 'Personalised recommendations',
    description:
      'Use what you view, the stores you follow and the interests you chose to pick your For You feed. Off by default; you still see popular and new products.',
  },
};

const DOCUMENT_TEXT: Record<
  VerificationDocumentKind,
  { title: string; hint: string; optional: boolean }
> = {
  government_id: {
    title: 'Government ID',
    hint: 'NIN slip, international passport, driver’s licence or voter’s card. All four corners, easy to read.',
    optional: false,
  },
  proof_of_address: {
    title: 'Proof of address',
    hint: 'A utility bill or bank statement from the last 3 months, with your name and address.',
    optional: false,
  },
  cac_certificate: {
    title: 'CAC certificate',
    hint: 'Only if your business is registered with the Corporate Affairs Commission.',
    optional: true,
  },
};
const DOCUMENT_KINDS = Object.keys(DOCUMENT_TEXT) as VerificationDocumentKind[];

const TIER_TEXT: Record<VerificationTier, { name: string; allows: string }> = {
  0: { name: 'Tier 0 · Not verified', allows: 'You can sell and receive up to ₦50,000 in total.' },
  1: { name: 'Tier 1 · ID verified', allows: 'You can receive up to ₦5,000,000 a month.' },
  2: { name: 'Tier 2 · Fully verified', allows: 'No Nexa limit on what you receive.' },
};

const ID_LABEL = { bvn: 'BVN', nin: 'NIN' } as const;

/** FNV-1a. Stands in for the real server's keyed hash (HMAC with a secret). */
function numberKey(idType: 'bvn' | 'nin', number: string) {
  let h = 0x811c9dc5;
  for (const c of `${idType}:${number}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${idType}_${h.toString(16)}`;
}

export function maskIdNumber(number: string) {
  return `•••••••${number.slice(-4)}`;
}

const DOB = /^(\d{4})-(\d{2})-(\d{2})$/;

/** R8: 18 or over on `now` (Lagos dates are close enough for a birthday check). */
export const R8_MINIMUM_AGE = 18;
export function isAdult(dateOfBirth: string, now: number) {
  const m = DOB.exec(dateOfBirth);
  if (!m) return false;
  const today = new Date(now);
  let age = today.getUTCFullYear() - +m[1]!;
  const month = today.getUTCMonth() + 1;
  if (month < +m[2]! || (month === +m[2]! && today.getUTCDate() < +m[3]!)) age -= 1;
  return age >= R8_MINIMUM_AGE;
}

export class MockComplianceServer {
  private db: Db = this.fresh();
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  readonly verifier: IdentityVerifier;
  /** Memory only (never saved): full number and date of birth of manual-review cases. */
  private sealed = new Map<string, { number: string; dateOfBirth: string }>();
  private uploads = new Map<
    string,
    {
      userId: string;
      kind: VerificationDocumentKind;
      contentType: string;
      expiresAt: number;
      fileUri: string | null;
    }
  >();

  constructor(private readonly options: MockComplianceServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.verifier = options.verifier ?? new MockIdentityVerifier();
    options.auth.onReset(() => this.reset());
    options.earnings?.setTierLookup((id) => this.db.verification[id]?.tier ?? 0);
    options.earnings?.setR8PayLookup((id) => this.isVerifiedAdultNow(id));
    options.stores?.setVerifiedLookup(async (ownerId) => {
      // Only accounts are decided here; generated catalogue stores keep their own badge.
      if (!(await options.auth.findUserById(ownerId))) return undefined;
      return (await this.tierOf(ownerId)) >= 1;
    });
    options.auth.setDeletionBlockers((userId) => this.blockersOf(userId));
    options.auth.setLegalGate({
      checkNewAccount: (items) => this.checkNewAccount(items),
      record: async (userId, items, appVersion, device) => {
        await this.recordAcceptances(
          userId,
          items,
          appVersion,
          typeof device === 'string' ? device : null,
        );
      },
      checkSeller: (userId, items, appVersion, device) =>
        this.recordAcceptances(userId, items, appVersion, device, SELLER_DOCUMENTS, 'seller'),
    });
  }

  // ── State ─────────────────────────────────────────────────────────────────

  private fixtureAcceptances(u: Pick<Me, 'roles' | 'createdAt'>): AcceptanceRecord[] {
    const docs = u.roles.includes('seller')
      ? [...ACCOUNT_DOCUMENTS, ...SELLER_DOCUMENTS]
      : ACCOUNT_DOCUMENTS;
    return docs.map((documentId) => ({
      documentId,
      version: 1,
      acceptedAt: u.createdAt,
      appVersion: '1.0.0',
      device: 'Fixture phone',
    }));
  }

  /** @internal R8 fixtures: an extra mock login that accepted the documents when it joined. */
  async seedAcceptances(u: Me) {
    await this.ensureLoaded();
    this.db.acceptances[u.id] ??= this.fixtureAcceptances(u);
    await this.persist();
  }

  private fresh(): Db {
    const acceptances: Db['acceptances'] = {};
    const verification: Db['verification'] = {};
    for (const u of fixtureUsers) {
      acceptances[u.id] = this.fixtureAcceptances(u);
    }
    // Adaeze: Tier 1 (BVN), and her Tier 2 documents are with a reviewer.
    const at = '2026-11-20T10:00:00.000Z';
    verification.usr_adaeze = {
      ...this.blankState(),
      tier: 1,
      tier1: {
        status: 'verified',
        idType: 'bvn',
        maskedNumber: '•••••••4417',
        message: null,
        adult: true,
      },
      tier2: { status: 'in_review', note: null },
      documents: {
        government_id: {
          id: 'kdoc_fx_adaeze_id',
          status: 'in_review',
          fileName: 'nin-slip.jpg',
          contentType: 'image/jpeg',
          uploadId: 'upl_fx_1',
          rejectionReason: null,
          updatedAt: at,
        },
        proof_of_address: {
          id: 'kdoc_fx_adaeze_poa',
          status: 'in_review',
          fileName: 'ikedc-bill-nov.pdf',
          contentType: 'application/pdf',
          uploadId: 'upl_fx_2',
          rejectionReason: null,
          updatedAt: at,
        },
      },
      history: [
        { at, type: 'tier2_submitted', tier: 1, note: null },
        { at: '2026-10-02T09:00:00.000Z', type: 'tier1_verified', tier: 1, note: 'BVN' },
      ],
    };
    return {
      legal: {
        terms: [LEGAL_V1.terms],
        privacy: [LEGAL_V1.privacy],
        seller_agreement: [LEGAL_V1.seller_agreement],
        prohibited_items: [LEGAL_V1.prohibited_items],
        campaign_terms: [LEGAL_V1.campaign_terms],
        ugc_licence: [LEGAL_V1.ugc_licence],
        referral_terms: [LEGAL_V1.referral_terms],
        event_organiser_terms: [LEGAL_V1.event_organiser_terms],
        ticket_terms: [LEGAL_V1.ticket_terms],
      },
      acceptances,
      consents: {},
      verification,
      // 22200000005 already belongs to another account (both ID types).
      usedNumbers: {
        [numberKey('bvn', MOCK_ID_NUMBERS.alreadyUsed)]: 'usr_kola',
        [numberKey('nin', MOCK_ID_NUMBERS.alreadyUsed)]: 'usr_kola',
      },
      kyc: [
        {
          id: 'kyc_fx_adaeze_t2',
          kind: 'tier2',
          status: 'pending',
          userId: 'usr_adaeze',
          tierBefore: 1,
          idType: null,
          maskedNumber: null,
          numberKey: null,
          nameOnRecord: null,
          vendorName: null,
          vendorResult: null,
          documentKinds: ['government_id', 'proof_of_address'],
          decision: null,
          createdAt: at,
          version: 1,
        },
      ],
      seq: 1,
    };
  }

  private blankState(): VerificationState {
    return {
      tier: 0,
      tier1: { status: 'not_started', idType: null, maskedNumber: null, message: null },
      failures: [],
      tier2: { status: 'not_started', note: null },
      documents: {},
      history: [],
    };
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (!json) return;
        const fresh = this.fresh();
        const saved = JSON.parse(json) as Partial<Db>;
        // Documents added later (R14) are missing from an older saved state.
        this.db = { ...fresh, ...saved, legal: { ...fresh.legal, ...saved.legal } };
      })
      .catch(() => {
        this.db = this.fresh();
      });
    return this.loaded;
  }

  /** Loaded (other servers read tiers synchronously). */
  ready() {
    return this.ensureLoaded();
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock compliance state could not be saved'));
  }

  async reset() {
    this.db = this.fresh();
    this.sealed.clear();
    this.uploads.clear();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  private async user(authorization: string | undefined) {
    await this.ensureLoaded();
    return this.options.auth.resolveUser(authorization);
  }

  /** Sellers, and (R8) buyers with referral or ambassador pay. The earnings server decides. */
  private async payee(authorization: string | undefined) {
    const r = await this.user(authorization);
    if (r.error) return r;
    if (!(await this.mayBePaid(r.user)) && !(await this.brandContact(r.user.id))) {
      return { error: err(403, 'NOT_SELLER', 'Start selling to verify your identity.') };
    }
    return r;
  }

  private async mayBePaid(user: Me) {
    return this.options.earnings
      ? this.options.earnings.mayBePaid(user)
      : user.roles.includes('seller');
  }

  private state(userId: string): VerificationState {
    return (this.db.verification[userId] ??= this.blankState());
  }

  /** R8: a legal document's summary with this person's accepted version. */
  async documentSummary(id: LegalDocumentId, userId: string | null) {
    await this.ensureLoaded();
    return this.summaryOf(id, userId);
  }

  /** R8 fixtures only: a seeded person verified at Tier 1 (adult or not). */
  async seedTier1(userId: string, adult: boolean) {
    await this.ensureLoaded();
    const v = this.state(userId);
    v.tier = Math.max(v.tier, 1) as VerificationTier;
    v.tier1 = {
      status: 'verified',
      idType: 'nin',
      maskedNumber: '•••••••2081',
      message: null,
      adult,
    };
    this.event(v, 'tier1_verified', 'NIN');
    await this.persist();
  }

  /** R8: Tier 1 verified with a date of birth showing 18 or over. */
  private isVerifiedAdultNow(userId: string) {
    const v = this.db.verification[userId];
    return !!v && v.tier >= 1 && v.tier1.adult === true;
  }

  /** R7-1: 18 or over by a verified date of birth; undefined when none has been verified. */
  verifiedAdultOf(userId: string): boolean | undefined {
    const v = this.db.verification[userId];
    return v && v.tier >= 1 ? v.tier1.adult : undefined;
  }

  async isVerifiedAdult(userId: string) {
    await this.ensureLoaded();
    return this.isVerifiedAdultNow(userId);
  }

  /** For other servers (earnings, admin): the tier the server decided. */
  async tierOf(userId: string): Promise<VerificationTier> {
    await this.ensureLoaded();
    return this.db.verification[userId]?.tier ?? 0;
  }

  // ── Legal ─────────────────────────────────────────────────────────────────

  private current(id: LegalDocumentId) {
    const versions = this.db.legal[id];
    return versions[versions.length - 1]!;
  }

  private latestAcceptance(userId: string | null, id: LegalDocumentId) {
    if (!userId) return null;
    const mine = (this.db.acceptances[userId] ?? []).filter((a) => a.documentId === id);
    return mine.sort((a, b) => b.version - a.version)[0] ?? null;
  }

  private summaryOf(id: LegalDocumentId, userId: string | null): LegalDocumentSummary {
    const v = this.current(id);
    const accepted = this.latestAcceptance(userId, id);
    return {
      id,
      title: LEGAL_TITLES[id],
      version: v.version,
      effectiveDate: v.effectiveDate,
      draft: v.draft,
      acceptedVersion: accepted?.version ?? null,
      acceptedAt: accepted?.acceptedAt ?? null,
    };
  }

  /** R14: the campaign documents exist only while `campaigns` is on (set by the backend). */
  private campaignsOn: () => boolean = () => false;
  setCampaignsOn(on: () => boolean) {
    this.campaignsOn = on;
  }
  /** R14: a brand's contact may verify their identity without a store (set by the backend). */
  private brandContact: (userId: string) => Promise<boolean> = async () => false;
  setBrandContactLookup(lookup: (userId: string) => Promise<boolean>) {
    this.brandContact = lookup;
  }
  /** R15: the event documents exist only while `events` is on (set by the events mock). */
  private eventsOn: () => boolean = () => false;
  setEventsOn(on: () => boolean) {
    this.eventsOn = on;
  }
  private listed(id: string) {
    if (([...ORGANISER_DOCUMENTS, ...TICKET_DOCUMENTS] as string[]).includes(id))
      return this.eventsOn();
    return this.campaignsOn() || !(CAMPAIGN_DOCUMENTS as string[]).includes(id);
  }
  /** U-10: what a closed module added to the Legal and Consents lists waits with it. */
  private flagOn: (flag: 'referrals' | 'ambassadors' | 'forYouFeed') => boolean = () => true;
  setFlagSource(on: (flag: 'referrals' | 'ambassadors' | 'forYouFeed') => boolean) {
    this.flagOn = on;
  }

  /** R14: of these documents, the ones whose current version this person hasn't accepted. */
  async missingOf(userId: string | null, ids: LegalDocumentId[]) {
    await this.ensureLoaded();
    return ids
      .filter((id) => (this.latestAcceptance(userId, id)?.version ?? 0) < this.current(id).version)
      .map((id) => this.summaryOf(id, userId));
  }

  /** Public, optionally signed in (then with the accepted versions). */
  async listDocuments(authorization: string | undefined): Promise<MockResult<LegalDocumentList>> {
    await this.ensureLoaded();
    const userId = authorization ? ((await this.user(authorization)).user?.id ?? null) : null;
    // The referral terms are listed with their module, and to anyone who accepted them.
    const referrals = this.flagOn('referrals') || this.flagOn('ambassadors');
    const ids = (Object.keys(LEGAL_TITLES) as LegalDocumentId[]).filter(
      (id) =>
        this.listed(id) &&
        (id !== 'referral_terms' || referrals || !!(userId && this.latestAcceptance(userId, id))),
    );
    return ok({ data: ids.map((id) => this.summaryOf(id, userId)) });
  }

  async getDocument(id: string, version?: number): Promise<MockResult<LegalDocument>> {
    await this.ensureLoaded();
    const versions = this.db.legal[id as LegalDocumentId];
    if (!versions || !this.listed(id))
      return err(404, 'NOT_FOUND', 'We couldn’t find that document.');
    const v = version ? versions.find((x) => x.version === version) : versions.at(-1);
    if (!v) return err(404, 'NOT_FOUND', 'We couldn’t find that version.');
    return ok({
      id: id as LegalDocumentId,
      title: LEGAL_TITLES[id as LegalDocumentId],
      version: v.version,
      effectiveDate: v.effectiveDate,
      draft: v.draft,
      changeSummary: v.changeSummary,
      sections: v.sections,
    });
  }

  private requirementsFor(userId: string | null, roles: Me['roles']): LegalRequirement[] {
    const docs: [LegalDocumentId, LegalRequirement['reason']][] = [
      ...ACCOUNT_DOCUMENTS.map((d) => [d, 'new_account'] as [LegalDocumentId, 'new_account']),
      ...(roles.includes('seller')
        ? SELLER_DOCUMENTS.map((d) => [d, 'seller'] as [LegalDocumentId, 'seller'])
        : []),
    ];
    const out: LegalRequirement[] = [];
    for (const [id, firstReason] of docs) {
      const accepted = this.latestAcceptance(userId, id);
      const v = this.current(id);
      if (accepted && accepted.version >= v.version) continue;
      out.push({
        reason: accepted ? 'new_version' : firstReason,
        document: this.summaryOf(id, userId),
        changeSummary: accepted ? v.changeSummary : null,
      });
    }
    return out;
  }

  async required(authorization: string | undefined): Promise<MockResult<LegalRequired>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok({ data: this.requirementsFor(user.id, user.roles) });
  }

  /**
   * For auth and becoming a seller: the documents still to accept for a purpose, or [] when
   * done. `null` user = a new account (nothing accepted yet).
   */
  async missingFor(userId: string | null, purpose: 'account' | 'seller') {
    await this.ensureLoaded();
    const ids = purpose === 'account' ? ACCOUNT_DOCUMENTS : SELLER_DOCUMENTS;
    return ids
      .filter((id) => (this.latestAcceptance(userId, id)?.version ?? 0) < this.current(id).version)
      .map((id) => this.summaryOf(id, userId));
  }

  /** A new account must send the current Terms and Privacy policy versions. */
  async checkNewAccount(items: unknown): Promise<MockResult<never> | null> {
    await this.ensureLoaded();
    const list = Array.isArray(items) ? (items as LegalAcceptanceItem[]) : [];
    const ok = ACCOUNT_DOCUMENTS.every((id) =>
      list.some((i) => i?.documentId === id && i.version === this.current(id).version),
    );
    return ok
      ? null
      : this.acceptanceRequired(
          ACCOUNT_DOCUMENTS.map((id) => this.summaryOf(id, null)),
          'account',
        );
  }

  /** The ACCEPTANCE_REQUIRED error with the documents to show. */
  acceptanceRequired(documents: LegalDocumentSummary[], purpose: 'account' | 'seller') {
    return err(
      409,
      'ACCEPTANCE_REQUIRED',
      purpose === 'account'
        ? 'Please read and accept the Terms of service and Privacy policy to continue.'
        : 'Please read and accept the Seller agreement and Prohibited items policy to start selling.',
      { documents },
    );
  }

  /**
   * Checks the versions sent cover `needed` and are current, then records them. Returns the
   * error to send, or null when recorded.
   */
  async recordAcceptances(
    userId: string,
    items: unknown,
    appVersion: unknown,
    device: string | null,
    needed: LegalDocumentId[] = [],
    purpose: 'account' | 'seller' = 'account',
  ): Promise<MockResult<never> | null> {
    await this.ensureLoaded();
    const list = Array.isArray(items) ? (items as LegalAcceptanceItem[]) : [];
    const valid = list.filter(
      (i) => i && i.documentId in LEGAL_TITLES && Number.isInteger(i.version),
    );
    const stale = valid.filter((i) => i.version !== this.current(i.documentId).version);
    const missing = needed.filter((id) => !valid.some((i) => i.documentId === id));
    if (stale.length || missing.length || valid.length === 0) {
      const ids = [...new Set([...stale.map((i) => i.documentId), ...missing])];
      return this.acceptanceRequired(
        (ids.length ? ids : needed).map((id) => this.summaryOf(id, userId)),
        purpose,
      );
    }
    const at = this.iso();
    const mine = (this.db.acceptances[userId] ??= []);
    for (const i of valid) {
      mine.push({
        documentId: i.documentId,
        version: i.version,
        acceptedAt: at,
        appVersion: typeof appVersion === 'string' ? appVersion.slice(0, 40) : null,
        device,
      });
    }
    await this.persist();
    return null;
  }

  private acceptanceViews(userId: string): LegalAcceptance[] {
    return [...(this.db.acceptances[userId] ?? [])]
      .sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt))
      .map((a) => ({ ...a, title: LEGAL_TITLES[a.documentId] }));
  }

  async listAcceptances(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok({ data: this.acceptanceViews(user.id) });
  }

  async accept(
    authorization: string | undefined,
    body: { acceptances?: unknown; appVersion?: unknown },
  ) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!Array.isArray(body?.acceptances) || body.acceptances.length === 0) {
      return err(400, 'VALIDATION_ERROR', 'Choose the documents you accept.');
    }
    const device = this.options.auth.deviceOf(authorization);
    const refused = await this.recordAcceptances(
      user.id,
      body.acceptances,
      body.appVersion,
      device,
    );
    return refused ?? ok({ data: this.acceptanceViews(user.id) });
  }

  /** Dev settings → Legal → "Publish v2": new versions everyone must accept again. */
  async publishNewVersion(ids: LegalDocumentId[] = ['terms', 'privacy']) {
    await this.ensureLoaded();
    const effective = this.iso(this.now()).slice(0, 10);
    for (const id of ids) this.db.legal[id].push(nextVersion(this.current(id), effective));
    await this.persist();
  }

  // ── Consents ──────────────────────────────────────────────────────────────

  /** R10: may this user's feed be personalised (the F13 consent, off by default)? */
  async personalisationOn(userId: string) {
    await this.ensureLoaded();
    return this.db.consents[userId]?.personalisation?.granted ?? false;
  }

  private consentViews(userId: string): Consent[] {
    const mine = this.db.consents[userId] ?? {};
    // Personalisation only feeds For You: it is asked with that module. Someone who already said
    // yes always sees it, so they can say no.
    const shown = (key: ConsentKey) =>
      key !== 'personalisation' || this.flagOn('forYouFeed') || mine[key]?.granted;
    return (Object.keys(CONSENT_TEXT) as ConsentKey[]).filter(shown).map((key) => ({
      key,
      ...CONSENT_TEXT[key],
      granted: mine[key]?.granted ?? false,
      updatedAt: mine[key]?.updatedAt ?? null,
    }));
  }

  async getConsents(authorization: string | undefined): Promise<MockResult<ConsentList>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok({ data: this.consentViews(user.id) });
  }

  async updateConsents(
    authorization: string | undefined,
    body: { consents?: Record<string, unknown> },
  ): Promise<MockResult<ConsentList>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const changes = body?.consents;
    const entries = changes && typeof changes === 'object' ? Object.entries(changes) : [];
    if (
      entries.length === 0 ||
      entries.some(([k, v]) => !(k in CONSENT_TEXT) || typeof v !== 'boolean')
    ) {
      return err(400, 'VALIDATION_ERROR', 'Send marketing or personalisation as true or false.');
    }
    const mine = (this.db.consents[user.id] ??= {});
    for (const [k, v] of entries) {
      mine[k as ConsentKey] = { granted: v as boolean, updatedAt: this.iso() };
    }
    await this.persist();
    return ok({ data: this.consentViews(user.id) });
  }

  // ── Verification ──────────────────────────────────────────────────────────

  private failuresToday(v: VerificationState) {
    const start = lagosDayStart(this.now());
    return v.failures.filter((t) => t >= start).length;
  }

  private nextLagosMidnight() {
    return this.iso(lagosDayStart(this.now()) + DAY);
  }

  private documentViews(v: VerificationState): VerificationDocument[] {
    return DOCUMENT_KINDS.map((kind) => {
      const d = v.documents[kind];
      return {
        kind,
        ...DOCUMENT_TEXT[kind],
        status: d?.status ?? 'missing',
        fileName: d?.fileName ?? null,
        rejectionReason: d?.rejectionReason ?? null,
        updatedAt: d?.updatedAt ?? null,
      };
    });
  }

  private async view(userId: string): Promise<Verification> {
    const v = this.state(userId);
    // R8: a buyer's pay waits for Tier 1, so the Tier 0 limit (sales money) isn't theirs.
    const buyer = !(await this.options.auth.findUserById(userId))?.roles.includes('seller');
    const rule = buyer && v.tier === 0 ? null : payoutLimitFor(v.tier);
    const usage = (await this.options.earnings?.payoutLimit(userId)) ?? null;
    let limit: Verification['limit'] = null;
    if (rule) {
      const used = usage?.received ?? 0;
      const month = new Date(this.now() + 3_600_000).toLocaleString('en-GB', {
        month: 'long',
        timeZone: 'UTC',
      });
      limit = {
        amount: { amountKobo: rule.limitKobo, currency: 'NGN' },
        used: { amountKobo: used, currency: 'NGN' },
        period: rule.period,
        periodLabel: rule.period === 'month' ? `This month (${month})` : 'In total',
        progressPercent: Math.min(100, Math.floor((used * 100) / rule.limitKobo)),
        reached: used >= rule.limitKobo,
      };
    }
    const left = Math.max(0, KYC_MAX_FAILED_ATTEMPTS_PER_DAY - this.failuresToday(v));
    const nextTier: Verification['nextTier'] =
      v.tier === 0
        ? {
            tier: 1,
            tierName: TIER_TEXT[1].name,
            unlocks: 'Receive up to ₦5,000,000 a month.',
            requirements: ['Your BVN or NIN', 'Your date of birth'],
          }
        : v.tier === 1
          ? {
              tier: 2,
              tierName: TIER_TEXT[2].name,
              unlocks: 'No Nexa limit on what you receive.',
              requirements: [
                'A government ID',
                'Proof of address from the last 3 months',
                'Your CAC certificate, if your business is registered',
              ],
            }
          : null;
    return {
      tier: v.tier,
      tierName: TIER_TEXT[v.tier].name,
      allows:
        buyer && v.tier === 0
          ? `Verify your identity to receive ${this.campaignsOn() ? 'referral, ambassador and campaign' : 'referral and ambassador'} pay. You need to be 18 or older.`
          : TIER_TEXT[v.tier].allows,
      limit,
      nextTier,
      tier1: {
        status: v.tier1.status,
        idType: v.tier1.idType,
        maskedNumber: v.tier1.maskedNumber,
        attemptsLeft: left,
        retryAt: left === 0 ? this.nextLagosMidnight() : null,
        reviewEta: v.tier1.status === 'manual_review' ? KYC_REVIEW_ETA : null,
        message: v.tier1.message,
      },
      tier2: {
        status: v.tier < 1 && v.tier2.status === 'not_started' ? 'unavailable' : v.tier2.status,
        documents: this.documentViews(v),
        note: v.tier2.note,
      },
      liveness: { required: false, status: 'not_available' },
      history: [...v.history].sort((a, b) => b.at.localeCompare(a.at)),
    };
  }

  async getVerification(authorization: string | undefined): Promise<MockResult<Verification>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    return ok(await this.view(user.id));
  }

  private event(v: VerificationState, type: VerificationEvent['type'], note: string | null) {
    v.history.push({ at: this.iso(), type, tier: v.tier, note });
  }

  async startTier1(
    authorization: string | undefined,
    body: { idType?: unknown; number?: unknown; dateOfBirth?: unknown },
  ): Promise<MockResult<Verification>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const idType = body?.idType;
    if (idType !== 'bvn' && idType !== 'nin') {
      return err(400, 'VALIDATION_ERROR', 'Choose BVN or NIN.');
    }
    const label = ID_LABEL[idType];
    const number = typeof body.number === 'string' ? body.number : '';
    if (!/^\d{11}$/.test(number)) {
      return err(400, 'VALIDATION_ERROR', `A ${label} has 11 digits.`);
    }
    const dob = typeof body.dateOfBirth === 'string' ? DOB.exec(body.dateOfBirth) : null;
    const dobMs = dob ? Date.UTC(+dob[1]!, +dob[2]! - 1, +dob[3]!) : NaN;
    if (!dob || Number.isNaN(dobMs) || dobMs > this.now()) {
      return err(400, 'VALIDATION_ERROR', 'Enter your date of birth.');
    }
    const v = this.state(user.id);
    if (v.tier1.status === 'verified' || v.tier >= 1) {
      return err(409, 'INVALID_STATE', 'Your identity is already verified.');
    }
    if (v.tier1.status === 'manual_review') {
      return err(409, 'INVALID_STATE', 'We’re already checking your details.');
    }
    if (this.failuresToday(v) >= KYC_MAX_FAILED_ATTEMPTS_PER_DAY) {
      return err(
        429,
        'KYC_ATTEMPTS_EXCEEDED',
        `You’ve used all ${KYC_MAX_FAILED_ATTEMPTS_PER_DAY} attempts for today. Try again tomorrow.`,
        { retryAt: this.nextLagosMidnight() },
      );
    }

    const account = await this.options.earnings?.adminPayoutAccount(user.id);
    const fullName = account?.accountName ?? user.displayName ?? '';
    const result = await this.verifier.check({
      idType,
      number,
      dateOfBirth: body.dateOfBirth as string,
      fullName,
    });
    if (result.status === 'unavailable') {
      return err(
        503,
        'KYC_VENDOR_DOWN',
        'We can’t check identities right now. Please try again in a few minutes.',
      );
    }

    const fail = async (status: number, code: string, message: string, tellAttempts = true) => {
      v.failures.push(this.now());
      this.event(v, 'tier1_failed', code);
      await this.persist();
      const left = KYC_MAX_FAILED_ATTEMPTS_PER_DAY - this.failuresToday(v);
      const suffix = !tellAttempts
        ? ''
        : left > 0
          ? ` ${left} ${left === 1 ? 'attempt' : 'attempts'} left today.`
          : ' No attempts left today. Try again tomorrow.';
      return err(
        status,
        code,
        `${message}${suffix}`,
        left > 0
          ? undefined
          : {
              retryAt: this.nextLagosMidnight(),
            },
      );
    };

    const key = numberKey(idType, number);
    const owner = this.db.usedNumbers[key];
    if (owner && owner !== user.id) {
      return fail(
        409,
        'KYC_ALREADY_USED',
        `This ${label} is already linked to another Nexa Hub account. Contact support if it’s yours.`,
        false,
      );
    }
    if (result.status === 'not_found') {
      return fail(
        400,
        'KYC_INVALID_NUMBER',
        `We couldn’t find that ${label}. Check the 11 digits and try again.`,
      );
    }
    if (result.status === 'found' && !result.dobMatch) {
      return fail(422, 'KYC_DOB_MISMATCH', `The date of birth doesn’t match this ${label}.`);
    }
    if (result.status === 'found' && !result.nameMatch) {
      const against = account
        ? `the name on your payout account (${account.accountName})`
        : `the name on your profile (${fullName})`;
      return fail(
        422,
        'KYC_NAME_MISMATCH',
        `The name on this ${label} doesn’t match ${against}. Update your ${account ? 'bank account' : 'profile'} or contact support.`,
        false,
      );
    }

    v.tier1.idType = idType;
    v.tier1.maskedNumber = maskIdNumber(number);
    if (result.status === 'needs_review') {
      v.tier1.status = 'manual_review';
      v.tier1.message = 'We need a person to check your details. You’ll get a notification.';
      const id = this.id('kyc');
      this.sealed.set(id, { number, dateOfBirth: body.dateOfBirth as string });
      this.db.kyc.push({
        id,
        kind: 'tier1_manual',
        status: 'pending',
        userId: user.id,
        tierBefore: v.tier,
        idType,
        maskedNumber: v.tier1.maskedNumber,
        numberKey: key,
        nameOnRecord: result.nameOnRecord,
        vendorName: this.verifier.name,
        vendorResult: 'Partial name match: needs a person',
        documentKinds: [],
        decision: null,
        createdAt: this.iso(),
        version: 1,
      });
      this.event(v, 'tier1_manual_review', label);
    } else {
      v.tier1.status = 'verified';
      v.tier1.message = null;
      v.tier1.adult = isAdult(body.dateOfBirth as string, this.now());
      v.tier = Math.max(v.tier, 1) as VerificationTier;
      this.db.usedNumbers[key] = user.id;
      this.event(v, 'tier1_verified', label);
    }
    await this.persist();
    await this.options.stores?.refreshVerified(user.id);
    return ok(await this.view(user.id));
  }

  async requestUpload(
    authorization: string | undefined,
    body: { kind?: unknown; contentType?: unknown; sizeBytes?: unknown },
  ): Promise<MockResult<UploadTicket>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const kind = body?.kind as VerificationDocumentKind;
    if (!DOCUMENT_KINDS.includes(kind)) {
      return err(400, 'VALIDATION_ERROR', 'Choose which document this is.');
    }
    const contentType = String(body.contentType ?? '');
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(contentType)) {
      return err(400, 'FILE_TYPE_NOT_ALLOWED', 'Use a photo (JPEG or PNG) or a PDF.');
    }
    const size = Number(body.sizeBytes);
    if (!Number.isInteger(size) || size < 1) {
      return err(400, 'VALIDATION_ERROR', 'sizeBytes must be a positive whole number.');
    }
    if (size > VERIFICATION_DOC_MAX_BYTES) {
      return err(400, 'FILE_TOO_LARGE', 'Documents can be up to 10 MB.');
    }
    const uploadId = this.id('kupl');
    const expiresAt = this.now() + 15 * 60_000;
    this.uploads.set(uploadId, { userId: user.id, kind, contentType, expiresAt, fileUri: null });
    return ok(
      {
        uploadId,
        uploadUrl: `${MOCK_UPLOAD_ORIGIN}/kyc/${uploadId}?signature=mock`,
        method: 'PUT' as const,
        headers: { 'Content-Type': contentType },
        expiresAt: this.iso(expiresAt),
        maxBytes: VERIFICATION_DOC_MAX_BYTES,
      },
      201,
    );
  }

  /** The mock uploader's simulated PUT finished (the real file goes to private storage). */
  receiveUpload(uploadId: string, fileUri: string): boolean {
    const u = this.uploads.get(uploadId);
    if (!u || this.now() > u.expiresAt) return false;
    u.fileUri = fileUri;
    return true;
  }

  async attachDocument(
    authorization: string | undefined,
    body: { kind?: unknown; uploadId?: unknown; fileName?: unknown },
  ): Promise<MockResult<Verification>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const v = this.state(user.id);
    const kind = body?.kind as VerificationDocumentKind;
    const upload = typeof body?.uploadId === 'string' ? this.uploads.get(body.uploadId) : null;
    if (!upload || upload.userId !== user.id || upload.kind !== kind || !upload.fileUri) {
      return err(400, 'VALIDATION_ERROR', 'That upload isn’t finished. Try again.');
    }
    if (v.tier < 1) {
      return err(409, 'INVALID_STATE', 'Verify your BVN or NIN first.');
    }
    if (v.tier2.status === 'in_review' || v.tier2.status === 'approved') {
      return err(409, 'INVALID_STATE', 'Your documents are already with our team.');
    }
    if (v.documents[kind]?.status === 'approved') {
      return err(409, 'INVALID_STATE', 'This document is already approved.');
    }
    const name = typeof body.fileName === 'string' ? body.fileName.slice(0, 120) : null;
    v.documents[kind] = {
      id: this.id('kdoc'),
      status: 'uploaded',
      fileName: name,
      contentType: upload.contentType,
      uploadId: body.uploadId as string,
      rejectionReason: null,
      updatedAt: this.iso(),
    };
    this.uploads.delete(body.uploadId as string);
    v.tier2.status = 'collecting';
    await this.persist();
    return ok(await this.view(user.id));
  }

  async submitTier2(authorization: string | undefined): Promise<MockResult<Verification>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const v = this.state(user.id);
    if (v.tier < 1) return err(409, 'INVALID_STATE', 'Verify your BVN or NIN first.');
    if (v.tier2.status === 'in_review' || v.tier2.status === 'approved') {
      return err(409, 'INVALID_STATE', 'Your documents are already with our team.');
    }
    const required = DOCUMENT_KINDS.filter((k) => !DOCUMENT_TEXT[k].optional);
    if (required.some((k) => v.documents[k]?.status !== 'uploaded')) {
      return err(409, 'INVALID_STATE', 'Add your government ID and proof of address first.');
    }
    const kinds = DOCUMENT_KINDS.filter((k) => v.documents[k]?.status === 'uploaded');
    for (const k of kinds) v.documents[k]!.status = 'in_review';
    v.tier2 = { status: 'in_review', note: null };
    this.db.kyc.push({
      id: this.id('kyc'),
      kind: 'tier2',
      status: 'pending',
      userId: user.id,
      tierBefore: v.tier,
      idType: null,
      maskedNumber: null,
      numberKey: null,
      nameOnRecord: null,
      vendorName: null,
      vendorResult: null,
      documentKinds: kinds,
      decision: null,
      createdAt: this.iso(),
      version: 1,
    });
    this.event(v, 'tier2_submitted', null);
    await this.persist();
    return ok(await this.view(user.id));
  }

  // ── Admin KYC (the admin server checks roles, reasons, versions and audits) ──

  async kycCases() {
    await this.ensureLoaded();
    return [...this.db.kyc].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async kycRecord(id: string) {
    await this.ensureLoaded();
    return this.db.kyc.find((k) => k.id === id) ?? null;
  }

  /** The case as the panel shows it (documents with their ids; the number masked). */
  kycDocuments(k: KycRecord): KycCase['documents'] {
    const v = this.state(k.userId);
    return k.documentKinds.flatMap((kind) => {
      const d = v.documents[kind];
      return d
        ? [
            {
              id: d.id,
              kind,
              title: DOCUMENT_TEXT[kind].title,
              fileName: d.fileName,
              contentType: d.contentType,
              status: d.status,
            },
          ]
        : [];
    });
  }

  /** Memory only; null when the mock restarted since (the real server has an encrypted copy). */
  sealedOf(id: string) {
    return this.sealed.get(id) ?? null;
  }

  async decideKyc(
    id: string,
    outcome: 'approve' | 'reject',
    by: AdminActor,
    reason: string,
    sellerNote: string | null,
  ) {
    await this.ensureLoaded();
    const k = this.db.kyc.find((x) => x.id === id);
    if (!k || k.status !== 'pending') return null;
    const v = this.state(k.userId);
    k.status = outcome === 'approve' ? 'approved' : 'rejected';
    k.version += 1;
    k.decision = { by, at: this.iso(), reason, sellerNote };
    if (k.kind === 'tier1_manual') {
      if (outcome === 'approve') {
        v.tier1.status = 'verified';
        v.tier1.message = null;
        const dob = this.sealed.get(id)?.dateOfBirth;
        // A lost date is "not known": referral pay still waits (it needs a yes).
        v.tier1.adult = dob ? isAdult(dob, this.now()) : undefined;
        v.tier = Math.max(v.tier, 1) as VerificationTier;
        if (k.numberKey) this.db.usedNumbers[k.numberKey] = k.userId;
        this.event(v, 'tier1_verified', 'Approved after review');
      } else {
        v.tier1.status = 'rejected';
        v.tier1.message = sellerNote;
        this.event(v, 'tier1_rejected', sellerNote);
      }
      this.sealed.delete(id);
    } else {
      for (const kind of k.documentKinds) {
        const d = v.documents[kind];
        if (!d || d.status !== 'in_review') continue;
        d.status = outcome === 'approve' ? 'approved' : 'rejected';
        d.rejectionReason = outcome === 'approve' ? null : sellerNote;
        d.updatedAt = this.iso();
      }
      if (outcome === 'approve') {
        v.tier = 2;
        v.tier2 = { status: 'approved', note: null };
        this.event(v, 'tier2_approved', null);
      } else {
        v.tier2 = { status: 'rejected', note: sellerNote };
        this.event(v, 'tier2_rejected', sellerNote);
      }
    }
    await this.persist();
    await this.options.stores?.refreshVerified(k.userId);
    return k;
  }

  // ── Data rights ───────────────────────────────────────────────────────────

  async blockersOf(userId: string): Promise<DeletionBlocker[]> {
    await this.ensureLoaded();
    const blockers: DeletionBlocker[] = [];
    const orders = (await this.options.orders?.allOrders()) ?? [];
    const open = orders.filter((o) => o.userId === userId && o.status === 'paid');
    if (open.length) {
      blockers.push({
        reason: 'open_orders',
        message:
          open.length === 1
            ? 'You have 1 order that isn’t finished yet.'
            : `You have ${open.length} orders that aren’t finished yet.`,
        target: '/orders',
      });
    }
    const disputes = (await this.options.disputes?.allDisputes()) ?? [];
    const openCases = disputes.filter(
      (d) =>
        (d.buyerId === userId || d.sellerId === userId) &&
        !FINAL_DISPUTE_STATUSES.includes(d.status),
    );
    if (openCases.length) {
      blockers.push({
        reason: 'open_disputes',
        message:
          openCases.length === 1
            ? 'You have 1 refund request or dispute that isn’t closed.'
            : `You have ${openCases.length} refund requests or disputes that aren’t closed.`,
        target: '/disputes',
      });
    }
    const earnings = this.options.earnings;
    if (earnings) {
      const payout = await earnings.openPayout(userId);
      if (payout) {
        blockers.push({
          reason: 'pending_payout',
          message: `A payout of ${naira(payout.amountKobo)} is still on its way to your bank.`,
          target: '/seller/payout-history',
        });
      }
      const figures = await earnings.payoutFigures(userId);
      const unpaid = figures.pendingKobo + figures.availableKobo;
      if (unpaid > 0) {
        blockers.push({
          reason: 'unpaid_earnings',
          message: `You have ${naira(unpaid)} in earnings that hasn’t been paid out yet.`,
          target: '/seller/earnings',
        });
      }
    }
    return blockers;
  }

  async getDeletion(authorization: string | undefined): Promise<MockResult<DeletionInfo>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const seller = user.roles.includes('seller');
    const paid = await this.mayBePaid(user);
    return ok({
      waitingPeriodDays: DATA_DELETION_WAITING_DAYS,
      deleted: [
        'Your profile, photo and username',
        ...(seller ? ['Your store and products (taken down at once)'] : []),
        'Your chats, saved items and settings',
      ],
      kept: [
        'Orders and payment records (kept by law)',
        ...(paid ? ['Earnings, payout and identity-check records (kept by law)'] : []),
        'What you accepted and when (Terms, Privacy policy)',
      ],
      blockers: await this.blockersOf(user.id),
      scheduled: await this.options.auth.deletionOf(user.id),
    });
  }

  // ── Admin: the user detail page ───────────────────────────────────────────

  async complianceOf(userId: string): Promise<AdminUserCompliance> {
    await this.ensureLoaded();
    const v = this.db.verification[userId];
    return {
      tier: v?.tier ?? 0,
      tierHistory: v ? [...v.history].sort((a, b) => b.at.localeCompare(a.at)) : [],
      acceptances: this.acceptanceViews(userId),
      consents: this.consentViews(userId),
      deletesAt: (await this.options.auth.deletionOf(userId))?.deletesAt ?? null,
    };
  }
}
