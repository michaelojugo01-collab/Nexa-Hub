import {
  SELLER_NOTE_MAX,
  SELLER_NOTE_MIN,
  type AdminRevealedValue,
  type KycCase,
  type KycDocumentLink,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { Account, MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

/** F13: document links last 5 minutes; a revealed number 60 seconds. */
export const KYC_DOCUMENT_LINK_TTL_MS = 5 * 60_000;
export const KYC_REVEAL_TTL_MS = 60_000;
export const MOCK_KYC_DOCUMENT_ORIGIN = 'https://kyc-documents.mock.nexahub.app';

/**
 * F13 KYC queue (finance and super-admin). The admin server checks the role, the reason and
 * the version and writes the audit entry; the compliance server applies the decision (the
 * seller's tier changes there, and the app sees it on its next read). Audit entries name the
 * case and the field, never the number.
 */
export class AdminKyc {
  constructor(private readonly core: MockAdminServer) {}

  private get compliance() {
    return this.core.options.compliance;
  }

  private notFound() {
    return err(404, 'NOT_FOUND', 'We couldn’t find that case.');
  }

  private async view(
    k: NonNullable<
      Awaited<ReturnType<NonNullable<MockAdminServer['options']['compliance']>['kycRecord']>>
    >,
    account: Account,
  ): Promise<KycCase> {
    const me = await this.core.options.auth.findUserById(k.userId);
    const sealed = this.compliance!.sealedOf(k.id);
    return {
      id: k.id,
      kind: k.kind,
      status: k.status,
      user: {
        userId: k.userId,
        name: me?.displayName ?? me?.username ?? k.userId,
        storeName: me?.store?.name ?? null,
      },
      tierBefore: k.tierBefore,
      idType: k.idType,
      maskedNumber: k.maskedNumber,
      dateOfBirth: sealed?.dateOfBirth ?? null,
      nameOnRecord: k.nameOnRecord,
      vendorName: k.vendorName,
      vendorResult: k.vendorResult,
      documents: this.compliance!.kycDocuments(k),
      decision: k.decision,
      createdAt: k.createdAt,
      version: k.version,
      can: {
        decide: k.status === 'pending' && this.core.can(account.role, 'kyc.decide'),
        reveal: !!sealed && this.core.can(account.role, 'kyc.reveal'),
      },
    };
  }

  async list(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'kyc.view');
    if ('error' in auth) return auth.error;
    if (!this.compliance) return this.notFound();
    const status = query.get('status');
    const kind = query.get('kind');
    const rows = (await this.compliance.kycCases()).filter(
      (k) => (!status || k.status === status) && (!kind || k.kind === kind),
    );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    const data = await Promise.all(page.data.map((k) => this.view(k, auth.account)));
    return ok({ ...page, data });
  }

  async get(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'kyc.view');
    if ('error' in auth) return auth.error;
    const k = await this.compliance?.kycRecord(id);
    return k ? ok(await this.view(k, auth.account)) : this.notFound();
  }

  async decide(
    authorization: string | undefined,
    id: string,
    outcome: 'approve' | 'reject',
    body: { reason?: unknown; sellerNote?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'kyc.decide');
    if ('error' in auth) return auth.error;
    const { account } = auth;
    const k = await this.compliance?.kycRecord(id);
    if (!k) return this.notFound();
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    let sellerNote: string | null = null;
    if (outcome === 'reject') {
      sellerNote = typeof body.sellerNote === 'string' ? body.sellerNote.trim() : '';
      if (sellerNote.length < SELLER_NOTE_MIN || sellerNote.length > SELLER_NOTE_MAX) {
        return err(
          400,
          'VALIDATION_ERROR',
          `Write a note for the seller (${SELLER_NOTE_MIN}–${SELLER_NOTE_MAX} characters).`,
        );
      }
    }
    if (k.status !== 'pending') {
      return err(409, 'ALREADY_DECIDED', 'This was already decided by another admin.');
    }
    const stale = this.core.checkVersion(body.expectedVersion, k.version);
    if (stale) return stale;
    const before = { status: k.status, tier: await this.compliance!.tierOf(k.userId) };
    const decided = await this.compliance!.decideKyc(
      id,
      outcome,
      this.core.actor(account),
      reason.reason,
      sellerNote,
    );
    if (!decided) return err(409, 'ALREADY_DECIDED', 'This was already decided by another admin.');
    const me = await this.core.options.auth.findUserById(k.userId);
    this.core.audit(
      account,
      `kyc.${outcome}`,
      { type: 'kyc_case', id, label: me?.displayName ?? k.userId },
      before,
      { status: decided.status, tier: await this.compliance!.tierOf(k.userId) },
      reason.reason,
    );
    return ok(await this.view(decided, account));
  }

  async documentUrl(
    authorization: string | undefined,
    id: string,
    documentId: string,
    body: { reason?: unknown },
  ): Promise<MockResult<KycDocumentLink>> {
    const auth = this.core.guard(authorization, 'kyc.view');
    if ('error' in auth) return auth.error;
    const k = await this.compliance?.kycRecord(id);
    if (!k) return this.notFound();
    const doc = this.compliance!.kycDocuments(k).find((d) => d.id === documentId);
    if (!doc) return err(404, 'NOT_FOUND', 'We couldn’t find that document.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const expiresAt = this.core.now() + KYC_DOCUMENT_LINK_TTL_MS;
    this.core.audit(
      auth.account,
      'kyc.document_open',
      { type: 'kyc_case', id, label: doc.title },
      null,
      { documentId },
      reason.reason,
    );
    return ok({
      url: `${MOCK_KYC_DOCUMENT_ORIGIN}/${documentId}?signature=mock&expires=${expiresAt}`,
      expiresAt: this.core.iso(expiresAt),
    });
  }

  async reveal(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown },
  ): Promise<MockResult<AdminRevealedValue>> {
    const auth = this.core.guard(authorization, 'kyc.reveal');
    if ('error' in auth) return auth.error;
    const k = await this.compliance?.kycRecord(id);
    if (!k) return this.notFound();
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const sealed = this.compliance!.sealedOf(id);
    if (!sealed) return err(404, 'NOT_FOUND', 'There is no number to reveal on this case.');
    // The audit entry names the field, never the value.
    this.core.audit(
      auth.account,
      'kyc.reveal',
      { type: 'kyc_case', id, label: k.idType === 'nin' ? 'NIN' : 'BVN' },
      null,
      { field: 'id_number' },
      reason.reason,
    );
    return ok({
      field: 'id_number',
      value: sealed.number,
      expiresAt: this.core.iso(this.core.now() + KYC_REVEAL_TTL_MS),
    });
  }
}
