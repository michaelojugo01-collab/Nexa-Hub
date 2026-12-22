import type { AdminRole, AdminServiceOrder, AdminServiceOrderDetail } from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { ServiceAdminRaw } from '../services/server';
import type { MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that order.');

const STAGES = [
  'needs_requirements',
  'in_progress',
  'revision',
  'delivered',
  'completed',
  'refunded',
  'disputed',
];

/**
 * Admin: service orders and their escrow (R9 Part B, proposed). Viewing needs `disputes.view`;
 * force release and force refund need `disputes.decide`, a reason (10–500) and
 * `expectedVersion`, and are audited. Opening a brief or delivery file needs a reason too.
 */
export class AdminServices {
  constructor(private readonly core: MockAdminServer) {}

  private get orders() {
    return this.core.options.services;
  }

  private async row(raw: ServiceAdminRaw): Promise<AdminServiceOrder> {
    return { ...raw.row, seller: await this.core.partC.sellerRef(raw.sellerId) };
  }

  private async view(raw: ServiceAdminRaw, role: AdminRole): Promise<AdminServiceOrderDetail> {
    const decide = this.core.can(role, 'disputes.decide');
    return {
      ...(await this.row(raw)),
      ...raw.detail,
      can: {
        forceRelease: decide && raw.canForce,
        forceRefund: decide && raw.canForce,
        openFiles: this.core.can(role, 'disputes.view'),
      },
    };
  }

  /** The service part of a case in the disputes console, or null for other orders. */
  async detail(orderId: string, role: AdminRole) {
    const raw = await this.orders?.adminView(orderId);
    return raw ? this.view(raw, role) : null;
  }

  /** GET /admin/v1/service-orders */
  async list(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const stage = query.get('stage') || null;
    if (stage && !STAGES.includes(stage)) return err(400, 'VALIDATION_ERROR', 'Unknown stage.');
    const late = query.get('late') === 'true';
    const all = ((await this.orders?.adminList()) ?? []).filter(
      (r) => (!stage || r.row.stage === stage) && (!late || r.row.late),
    );
    const page = this.core.page(all, query);
    if ('error' in page) return page.error;
    return ok({
      data: await Promise.all(page.data.map((r) => this.row(r))),
      nextCursor: page.nextCursor,
    });
  }

  /** GET /admin/v1/service-orders/{id} */
  async get(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const view = await this.detail(id, auth.account.role);
    return view ? ok(view) : notFound();
  }

  /** POST /admin/v1/service-orders/{id}/{force-release|force-refund} */
  async act(
    authorization: string | undefined,
    id: string,
    action: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'disputes.decide');
    if ('error' in auth) return auth.error;
    if (action !== 'force-release' && action !== 'force-refund') {
      return err(400, 'VALIDATION_ERROR', 'Unknown action.');
    }
    const before = await this.orders?.adminView(id);
    if (!before) return notFound();
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, before.row.version);
    if (stale) return stale;
    if (!before.canForce || !(await this.orders!.adminForce(id, action))) {
      return err(
        409,
        'NOT_ALLOWED',
        before.row.money.state === 'in_escrow'
          ? 'This order can’t be settled now: a bank dispute is open or a refund is on its way.'
          : 'There’s no money in escrow on this order any more.',
      );
    }
    const after = (await this.orders!.adminView(id))!;
    this.core.audit(
      auth.account,
      action === 'force-release' ? 'service_order.force_release' : 'service_order.force_refund',
      { type: 'order', id, label: before.row.title },
      { stage: before.row.stage, money: before.row.money.state },
      { stage: after.row.stage, money: after.row.money.state },
      reason.reason,
    );
    return ok(await this.view(after, auth.account.role));
  }

  /** POST /admin/v1/service-orders/{id}/files/{fileId}/access */
  async openFile(
    authorization: string | undefined,
    id: string,
    fileId: string,
    body: { reason?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const order = await this.orders?.adminView(id);
    const link = await this.orders?.adminFile(id, fileId);
    if (!order || !link) return err(404, 'NOT_FOUND', 'We couldn’t find that file.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    this.core.audit(
      auth.account,
      'service_order.open_file',
      { type: 'order', id, label: order.row.title },
      null,
      { file: link.fileName },
      reason.reason,
    );
    return ok(link);
  }
}
