import type { MockResult } from '../auth/server';
import type { MockReferralServer } from '../referrals/server';
import type { MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

/**
 * R8 on the mock admin server: the referral review queue, campus ambassadors and monthly
 * ambassador pay. The core server checks the role, the reason and the version; the referral
 * server decides; every change is audited. Personal data stays masked.
 */
export class AdminPartR8 {
  private referrals: MockReferralServer | null = null;

  constructor(private readonly core: MockAdminServer) {}

  attach(referrals: MockReferralServer) {
    this.referrals = referrals;
  }

  private ready() {
    return this.referrals;
  }

  private page<T>(all: T[], query: Map<string, string>) {
    const start = Math.max(0, Number(query.get('cursor') ?? 0) || 0);
    const limit = Math.min(100, Math.max(1, Number(query.get('limit') ?? 25) || 25));
    return {
      data: all.slice(start, start + limit),
      nextCursor: start + limit < all.length ? String(start + limit) : null,
    };
  }

  async listReviews(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'referrals.view');
    if ('error' in auth) return auth.error;
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    const status = query.get('status') ?? 'pending';
    if (!['pending', 'approved', 'rejected'].includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'status is pending, approved or rejected.');
    }
    const { rows, pendingCount } = await r.adminReviews(status);
    return ok({ ...this.page(rows, query), pendingCount });
  }

  async getReview(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'referrals.view');
    if ('error' in auth) return auth.error;
    const review = await this.ready()?.adminReview(id);
    return review ? ok(review) : err(404, 'NOT_FOUND', 'We couldn’t find that referral.');
  }

  async decideReview(
    authorization: string | undefined,
    id: string,
    body: { decision?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'referrals.decide');
    if ('error' in auth) return auth.error;
    const decision = body?.decision;
    if (decision !== 'approve' && decision !== 'reject') {
      return err(400, 'VALIDATION_ERROR', 'Choose approve or reject.');
    }
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if (typeof body?.expectedVersion !== 'number') {
      return err(400, 'VALIDATION_ERROR', 'expectedVersion is required.');
    }
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    const result = await r.adminDecide(
      id,
      decision,
      this.core.actor(auth.account),
      reason.reason,
      body.expectedVersion,
    );
    if ('error' in result) return result.error!;
    this.core.audit(
      auth.account,
      `referrals.${decision}`,
      {
        type: 'referral_review',
        id,
        label: `${result.review.referrer.displayName} → ${result.review.referred.displayName}`,
      },
      { status: 'pending' },
      { status: result.review.status },
      reason.reason,
    );
    return ok(result.review);
  }

  async listAmbassadors(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'ambassadors.view');
    if ('error' in auth) return auth.error;
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    return ok(this.page(await r.adminAmbassadors(), query));
  }

  async setAmbassador(
    authorization: string | undefined,
    userId: string,
    body: { campusId?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'ambassadors.manage');
    if ('error' in auth) return auth.error;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if (typeof body?.expectedVersion !== 'number' || typeof body?.campusId !== 'string') {
      return err(400, 'VALIDATION_ERROR', 'campusId and expectedVersion are required.');
    }
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    const result = await r.adminSetAmbassador(userId, body.campusId, body.expectedVersion);
    if ('error' in result) return result.error!;
    this.core.audit(
      auth.account,
      'ambassadors.set',
      { type: 'ambassador', id: userId, label: result.ambassador.displayName },
      result.before,
      { active: true, campusId: body.campusId },
      reason.reason,
    );
    return ok(result.ambassador);
  }

  async removeAmbassador(
    authorization: string | undefined,
    userId: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'ambassadors.manage');
    if ('error' in auth) return auth.error;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if (typeof body?.expectedVersion !== 'number') {
      return err(400, 'VALIDATION_ERROR', 'expectedVersion is required.');
    }
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    const result = await r.adminRemoveAmbassador(userId, body.expectedVersion);
    if ('error' in result) return result.error!;
    this.core.audit(
      auth.account,
      'ambassadors.remove',
      { type: 'ambassador', id: userId, label: result.ambassador.displayName },
      { active: true },
      { active: false },
      reason.reason,
    );
    return ok(result.ambassador);
  }

  async getMonth(authorization: string | undefined, month: string) {
    const auth = this.core.guard(authorization, 'ambassadors.view');
    if ('error' in auth) return auth.error;
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    const result = await r.adminMonth(month);
    return 'error' in result ? result.error! : ok(result.month);
  }

  /** Decision 15: one finance admin; a second, different one above the thresholds. */
  async approveMonth(
    authorization: string | undefined,
    month: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'ambassadors.approve_pay');
    if ('error' in auth) return auth.error;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if (typeof body?.expectedVersion !== 'number') {
      return err(400, 'VALIDATION_ERROR', 'expectedVersion is required.');
    }
    const r = this.ready();
    if (!r) return err(404, 'NOT_FOUND', 'No mock referrals');
    const result = await r.adminApproveMonth(
      month,
      this.core.actor(auth.account),
      reason.reason,
      body.expectedVersion,
    );
    if ('error' in result) return result.error!;
    this.core.audit(
      auth.account,
      'ambassadors.approve_pay',
      { type: 'ambassador_month', id: month, label: result.month.label },
      { approvals: result.month.approvals.length - 1 },
      { approvals: result.month.approvals.length, status: result.month.status },
      reason.reason,
    );
    return ok(result.month);
  }

  async campuses(authorization: string | undefined) {
    const auth = this.core.guard(authorization, 'ambassadors.view');
    if ('error' in auth) return auth.error;
    return ok(this.ready()?.campuses() ?? []);
  }
}
