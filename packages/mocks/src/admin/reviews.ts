import type {
  AdminBadgeCandidate,
  AdminReview,
  AdminReviewAlert,
  BadgeCriteria,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { CandidateRecord, MockReviewServer } from '../reviews/server';
import type { MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const iso = (ms: number) => new Date(ms).toISOString();

type Body = { reason?: unknown; expectedVersion?: unknown };

/**
 * Admin: review moderation, bombing alerts, Verified approvals and badge criteria (R11,
 * proposed). Viewing needs `reviews.view` / `badges.view`; actions need `reviews.moderate` /
 * `badges.decide` (criteria: `badges.criteria`, super-admin), a reason (10–500) and
 * `expectedVersion`, and are audited. The seller never sees the admin's reason.
 */
export class AdminReviews {
  constructor(private readonly core: MockAdminServer) {}

  private get reviews(): MockReviewServer | undefined {
    return this.core.options.reviews;
  }

  private async reviewView(
    r: NonNullable<Awaited<ReturnType<MockReviewServer['adminReview']>>>,
  ): Promise<AdminReview> {
    const s = this.reviews!;
    return {
      id: r.id,
      rating: r.rating,
      text: r.text,
      photos: r.photos,
      reviewerName: r.reviewerName,
      reviewerMasked: `Account •••${r.userId.slice(-4)}`,
      accountAgeDays: await s.accountAgeDays(r),
      product: {
        id: r.productId,
        slug: r.productSlug,
        title: r.productTitle,
        imageUrl: r.productImage,
        storeSlug: r.storeSlug,
      },
      storeSlug: r.storeSlug,
      status: r.modStatus ?? 'kept',
      published: r.state === 'published',
      reports: r.reports.map((x) => ({ reason: x.reason, detail: x.detail, at: iso(x.at) })),
      heldBy: r.heldBy,
      signals: await s.signalsOf(r),
      createdAt: iso(r.createdAt),
      decidedNote: r.decidedNote,
      version: r.version,
    };
  }

  private alertView(
    a: NonNullable<Awaited<ReturnType<MockReviewServer['adminAlert']>>>,
  ): AdminReviewAlert {
    return {
      id: a.id,
      product: this.reviews!.productRef(a.productId),
      storeSlug: a.storeSlug,
      reviewIds: a.reviewIds,
      oneStarCount: a.reviewIds.length,
      windowStart: iso(a.windowStart),
      windowEnd: iso(a.windowEnd),
      status: a.status,
      raisedAt: iso(a.raisedAt),
      version: a.version,
    };
  }

  private candidateView(c: CandidateRecord): AdminBadgeCandidate {
    return {
      id: c.id,
      userId: c.userId,
      storeSlug: c.storeSlug,
      storeName: c.storeName,
      badge: c.badge,
      status: c.status,
      criteria: c.criteria,
      foundAt: iso(c.foundAt),
      decidedAt: c.decidedAt === null ? null : iso(c.decidedAt),
      note: c.note,
      version: c.version,
    };
  }

  private checks(
    authorization: string | undefined,
    permission: Parameters<MockAdminServer['guard']>[1],
    body?: Body,
  ) {
    const auth = this.core.guard(authorization, permission);
    if ('error' in auth) return { error: auth.error };
    if (!this.reviews) return { error: err(404, 'NOT_FOUND', 'No mock reviews') };
    if (body) {
      const reason = this.core.checkReason(body.reason);
      if ('error' in reason) return { error: reason.error };
      return { auth, reason: reason.reason };
    }
    return { auth, reason: '' };
  }

  /** GET /admin/v1/reviews (whole list; the handler paginates). */
  async list(authorization: string | undefined, query: Map<string, string>) {
    const c = this.checks(authorization, 'reviews.view');
    if ('error' in c) return c.error!;
    const status = query.get('status') ?? 'open';
    if (!['open', 'kept', 'hidden', 'removed', 'all'].includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status.');
    }
    const rows = await this.reviews!.adminReviews(status);
    return ok(await Promise.all(rows.map((r) => this.reviewView(r))));
  }

  /** POST /admin/v1/reviews/{id}/{keep|hide|remove|restore} */
  async act(authorization: string | undefined, id: string, action: string, body: Body) {
    const c = this.checks(authorization, 'reviews.moderate', body);
    if ('error' in c) return c.error!;
    if (!['keep', 'hide', 'remove', 'restore'].includes(action)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown action.');
    }
    const before = await this.reviews!.adminReview(id);
    if (!before || before.state === 'deleted')
      return err(404, 'NOT_FOUND', 'We couldn’t find that review.');
    const stale = this.core.checkVersion(body?.expectedVersion, before.version);
    if (stale) return stale;
    const was = { status: before.modStatus, published: before.state === 'published' };
    const after = await this.reviews!.adminAct(id, action as 'keep', c.reason);
    this.core.audit(
      c.auth.account,
      `review.${action}`,
      { type: 'review', id, label: `${after.productTitle} · ${after.rating}★` },
      was,
      { status: after.modStatus, published: after.state === 'published' },
      c.reason,
    );
    return ok(await this.reviewView(after));
  }

  async alerts(authorization: string | undefined) {
    const c = this.checks(authorization, 'reviews.view');
    if ('error' in c) return c.error!;
    return ok((await this.reviews!.adminAlerts()).map((a) => this.alertView(a)));
  }

  async actOnAlert(authorization: string | undefined, id: string, action: string, body: Body) {
    const c = this.checks(authorization, 'reviews.moderate', body);
    if ('error' in c) return c.error!;
    if (action !== 'hide-all' && action !== 'dismiss')
      return err(400, 'VALIDATION_ERROR', 'Unknown action.');
    const before = await this.reviews!.adminAlert(id);
    if (!before) return err(404, 'NOT_FOUND', 'We couldn’t find that alert.');
    const stale = this.core.checkVersion(body?.expectedVersion, before.version);
    if (stale) return stale;
    if (before.status !== 'open')
      return err(409, 'ALREADY_DECIDED', 'Someone already handled this alert.');
    const after = await this.reviews!.adminActOnAlert(id, action, c.reason);
    this.core.audit(
      c.auth.account,
      action === 'hide-all' ? 'review_alert.hide_all' : 'review_alert.dismiss',
      { type: 'review_alert', id, label: `${after.reviewIds.length} one-star reviews` },
      { status: 'open' },
      { status: after.status },
      c.reason,
    );
    return ok(this.alertView(after));
  }

  async candidates(authorization: string | undefined, query: Map<string, string>) {
    const c = this.checks(authorization, 'badges.view');
    if ('error' in c) return c.error!;
    const status = query.get('status') ?? 'pending';
    if (!['pending', 'awarded', 'rejected', 'revoked', 'all'].includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status.');
    }
    return ok((await this.reviews!.adminCandidates(status)).map((x) => this.candidateView(x)));
  }

  async decide(authorization: string | undefined, id: string, action: string, body: Body) {
    const c = this.checks(authorization, 'badges.decide', body);
    if ('error' in c) return c.error!;
    if (!['approve', 'reject', 'revoke'].includes(action))
      return err(400, 'VALIDATION_ERROR', 'Unknown action.');
    const before = await this.reviews!.adminCandidate(id);
    if (!before) return err(404, 'NOT_FOUND', 'We couldn’t find that badge.');
    const stale = this.core.checkVersion(body?.expectedVersion, before.version);
    if (stale) return stale;
    const allowed = action === 'revoke' ? before.status === 'awarded' : before.status === 'pending';
    if (!allowed) return err(409, 'ALREADY_DECIDED', 'This badge was already decided.');
    const was = before.status;
    const after = await this.reviews!.adminDecide(id, action as 'approve');
    this.core.audit(
      c.auth.account,
      `badge.${action}`,
      { type: 'badge', id, label: `${after.storeName} · Verified seller` },
      { status: was },
      { status: after.status },
      c.reason,
    );
    return ok(this.candidateView(after));
  }

  async run(authorization: string | undefined, body: Body) {
    const c = this.checks(authorization, 'badges.decide', body);
    if ('error' in c) return c.error!;
    const result = await this.reviews!.runJob();
    this.core.audit(
      c.auth.account,
      'badge.run_job',
      { type: 'badge', id: 'nightly', label: 'Nightly badge job' },
      null,
      result,
      c.reason,
    );
    return ok(result);
  }

  async getCriteria(authorization: string | undefined) {
    const c = this.checks(authorization, 'badges.view');
    if ('error' in c) return c.error!;
    return ok(await this.reviews!.criteria());
  }

  async putCriteria(
    authorization: string | undefined,
    body: { criteria?: Partial<BadgeCriteria>; reason?: unknown; expectedVersion?: unknown },
  ) {
    const c = this.checks(authorization, 'badges.criteria', body);
    if ('error' in c) return c.error!;
    const before = await this.reviews!.criteria();
    const stale = this.core.checkVersion(body?.expectedVersion, before.version);
    if (stale) return stale;
    const next = body.criteria ?? {};
    const keys: (keyof BadgeCriteria)[] = [
      'verifiedMinTier',
      'verifiedMinDays',
      'verifiedMinSales',
      'verifiedMaxDisputeRatePct',
      'verifiedReviewDisputeRatePct',
      'strikeFreeDays',
      'soldBadgeMinSales',
    ];
    const clean: Partial<BadgeCriteria> = {};
    for (const k of keys) {
      const v = next[k];
      if (v === undefined) continue;
      if (
        typeof v !== 'number' ||
        v < 0 ||
        (k === 'verifiedMinTier' && v > 2) ||
        (k.endsWith('Pct') && v > 100)
      ) {
        return err(400, 'VALIDATION_ERROR', `${k} is out of range.`);
      }
      clean[k] = v;
    }
    const after = await this.reviews!.setCriteria(clean);
    this.core.audit(
      c.auth.account,
      'badge.criteria',
      { type: 'badge_criteria', id: 'criteria', label: 'Badge criteria' },
      { ...before },
      { ...after },
      c.reason,
    );
    return ok(after);
  }
}
