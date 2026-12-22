import type { AdminPhysicalOrder, OrderStatus } from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { MockPhysicalOrderServer } from '../physical/orders';
import type { MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

const STATUSES: OrderStatus[] = [
  'paid',
  'accepted',
  'dispatched',
  'delivered',
  'confirmed',
  'returned',
  'refunded',
];

type Raw = NonNullable<Awaited<ReturnType<MockPhysicalOrderServer['adminView']>>>;

/**
 * Admin: physical orders, the courier adapter's status and the WhatsApp log (R5 Part B,
 * proposed). Viewing needs `disputes.view`; force-confirm and refund need `disputes.decide`,
 * a reason (10–500) and `expectedVersion`, and are audited. Nexa decides only what is in front
 * of it: escalated returns and reported problems ("needs Nexa"), or a refund support must give.
 */
export class AdminPhysical {
  constructor(private readonly core: MockAdminServer) {}

  private get orders(): MockPhysicalOrderServer | undefined {
    return this.core.options.physicalOrders;
  }

  private async view(raw: Raw, role: Parameters<MockAdminServer['can']>[0]) {
    const decide = this.core.can(role, 'disputes.decide');
    const seller = raw.sellerId
      ? await this.core.partC.sellerRef(raw.sellerId)
      : { userId: '', name: 'Unknown seller', storeName: null };
    const view: AdminPhysicalOrder = {
      id: raw.id,
      version: raw.version,
      number: raw.number,
      status: raw.status,
      stage: raw.stage,
      buyer: raw.buyer,
      seller,
      total: raw.total,
      delivery: raw.delivery,
      fulfilment: raw.fulfilment,
      timeline: raw.timeline,
      return: raw.return,
      problem: raw.problem,
      release: raw.release,
      can: {
        forceConfirm: decide && raw.canForceConfirm,
        refund: decide && raw.canRefund,
      },
      needsNexa: raw.needsNexa,
    };
    return view;
  }

  /** GET /admin/v1/physical-orders */
  async list(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status') ?? null;
    if (status && !STATUSES.includes(status as OrderStatus)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status.');
    }
    const needs = query.get('needsNexa');
    const all = this.orders
      ? await this.orders.adminList({
          status,
          needsNexa: needs === 'true' ? true : needs === 'false' ? false : null,
        })
      : [];
    const page = this.core.page(all, query);
    if ('error' in page) return page.error;
    return ok({
      data: await Promise.all(page.data.map((r) => this.view(r, auth.account.role))),
      nextCursor: page.nextCursor,
    });
  }

  /** GET /admin/v1/physical-orders/{id} */
  async get(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const raw = await this.orders?.adminView(id);
    if (!raw) return err(404, 'NOT_FOUND', 'We couldn’t find that order.');
    return ok(await this.view(raw, auth.account.role));
  }

  /** POST /admin/v1/physical-orders/{id}/{force-confirm|refund} */
  async act(
    authorization: string | undefined,
    id: string,
    action: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'disputes.decide');
    if ('error' in auth) return auth.error;
    if (action !== 'force-confirm' && action !== 'refund') {
      return err(400, 'VALIDATION_ERROR', 'Unknown action.');
    }
    const orders = this.orders;
    const before = await orders?.adminView(id);
    if (!orders || !before) return err(404, 'NOT_FOUND', 'We couldn’t find that order.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, before.version);
    if (stale) return stale;
    const allowed = action === 'refund' ? before.canRefund : before.canForceConfirm;
    if (!allowed) {
      return err(
        409,
        'NOT_ALLOWED',
        action === 'refund'
          ? 'This order was already refunded.'
          : 'There’s nothing held to release on this order.',
      );
    }
    if (action === 'refund') await orders.adminRefund(id, reason.reason);
    else await orders.adminForceConfirm(id, reason.reason);
    const after = (await orders.adminView(id))!;
    this.core.audit(
      auth.account,
      action === 'refund' ? 'physical_order.refund' : 'physical_order.force_confirm',
      { type: 'order', id, label: before.number },
      { status: before.status, release: before.release.state },
      { status: after.status, release: after.release.state },
      reason.reason,
    );
    return ok(await this.view(after, auth.account.role));
  }

  /** GET /admin/v1/couriers */
  async couriers(authorization: string | undefined) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    return ok(this.orders?.couriers.status() ?? { providers: [] });
  }

  /** GET /admin/v1/whatsapp-messages (numbers masked) */
  async whatsapp(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const all = ((await this.orders?.whatsappLog()) ?? []).map((m) => ({
      id: m.id,
      template: m.template,
      to: m.to,
      orderId: m.orderId,
      sentAt: new Date(m.sentAt).toISOString(),
      deliveredAt: m.deliveredAt === null ? null : new Date(m.deliveredAt).toISOString(),
      status: m.status,
      error: m.error,
    }));
    const page = this.core.page(all, query);
    if ('error' in page) return page.error;
    return ok({ data: page.data, nextCursor: page.nextCursor });
  }
}
