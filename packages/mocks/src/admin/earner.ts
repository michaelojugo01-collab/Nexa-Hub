import type { AdminEarner, AdminEarnerDetail } from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { publicLevel, rankOf } from '../earner/levels';
import type { MockEarnerServer } from '../earner/server';
import type { MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });

/**
 * Admin: Earner levels (R12 Part A, proposed). Look at a seller's level, volume, orders and
 * events; the only change is a fraud reset (`earners.reset`, reason, version, audited), which
 * leaves chosen orders out and works the level out again. There is no "set level".
 */
export class AdminEarnerPart {
  constructor(private readonly core: MockAdminServer) {}

  private get earner(): MockEarnerServer | undefined {
    return this.core.options.earner;
  }

  private async row(earner: MockEarnerServer, userId: string): Promise<AdminEarner> {
    const ref = await this.core.partC.sellerRef(userId);
    const store = await this.core.options.stores?.findStoreRecordByOwner(userId);
    const level = earner.currentLevel(userId);
    return {
      userId,
      name: ref.name === userId ? (store?.name ?? userId) : ref.name,
      storeName: ref.storeName ?? store?.name ?? null,
      level: level ? publicLevel(level) : null,
      volume: money(earner.volumeOf(userId)),
      linkedOrders: earner.ordersOf(userId).filter((o) => o.signals.length > 0).length,
      version: earner.versionOf(userId),
    };
  }

  /** GET /admin/v1/earners */
  async list(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'earners.view');
    if ('error' in auth) return auth.error;
    const earner = this.earner;
    await earner?.tick();
    let rows = earner
      ? await Promise.all(earner.sellerIds().map((id) => this.row(earner, id)))
      : [];
    const level = query.get('level');
    const q = query.get('q')?.trim().toLowerCase();
    if (level) rows = rows.filter((r) => r.level?.key === level);
    if (query.get('linked') === 'true') rows = rows.filter((r) => r.linkedOrders > 0);
    if (q) rows = rows.filter((r) => `${r.name} ${r.storeName ?? ''}`.toLowerCase().includes(q));
    rows.sort((a, b) => b.volume.amountKobo - a.volume.amountKobo);
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({ data: page.data, nextCursor: page.nextCursor });
  }

  private async detail(earner: MockEarnerServer, id: string, canReset: boolean) {
    const orders = [...earner.ordersOf(id)].sort((a, b) => b.completedAt - a.completedAt);
    return {
      ...(await this.row(earner, id)),
      orders: orders.slice(0, 50).map((o) => ({
        orderId: o.orderId,
        amount: money(o.amountKobo),
        completedAt: this.core.iso(o.completedAt),
        state: o.state,
        signals: o.signals,
      })),
      events: earner.eventsOf(id),
      canReset: canReset && orders.some((o) => o.state === 'counted'),
    } satisfies AdminEarnerDetail;
  }

  /** GET /admin/v1/earners/{id} */
  async get(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'earners.view');
    if ('error' in auth) return auth.error;
    const earner = this.earner;
    await earner?.tick();
    if (!earner || !earner.sellerIds().includes(id)) {
      return err(404, 'NOT_FOUND', 'This seller has no completed sales yet.');
    }
    return ok(await this.detail(earner, id, this.core.can(auth.account.role, 'earners.reset')));
  }

  /** POST /admin/v1/earners/{id}/fraud-reset */
  async fraudReset(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown; expectedVersion?: unknown; excludeOrderIds?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'earners.reset');
    if ('error' in auth) return auth.error;
    const earner = this.earner;
    await earner?.tick();
    if (!earner?.on() || !earner.sellerIds().includes(id)) {
      return err(404, 'NOT_FOUND', 'This seller has no completed sales yet.');
    }
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, earner.versionOf(id));
    if (stale) return stale;
    const ids = Array.isArray(body.excludeOrderIds) ? body.excludeOrderIds : [];
    const known = new Set(earner.ordersOf(id).map((o) => o.orderId));
    if (!ids.length || ids.some((o) => typeof o !== 'string' || !known.has(o))) {
      return err(400, 'VALIDATION_ERROR', 'Choose the orders to leave out.');
    }
    const facts = () => ({
      level: earner.currentLevel(id),
      volumeKobo: earner.volumeOf(id),
    });
    const before = facts();
    await earner.fraudReset(id, ids as string[]);
    const after = facts();
    const row = await this.row(earner, id);
    this.core.audit(
      auth.account,
      rankOf(after.level) < rankOf(before.level) ? 'earner.level_lowered' : 'earner.fraud_reset',
      { type: 'earner', id, label: row.name },
      before,
      { ...after, excludedOrders: ids },
      reason.reason,
    );
    return ok(await this.detail(earner, id, true));
  }
}
