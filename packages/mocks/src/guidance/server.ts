import type {
  Announcement,
  AnnouncementPage,
  AnnouncementPlacement,
  Explainer,
  ExplainerKey,
  SellerChecklist,
  SellerChecklistItem,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockBundleServer } from '../bundles/server';
import type { MockEarningsServer } from '../earnings/server';
import { mockLog as logger } from '../log';
import { platformFeeKobo, tipFeeKobo } from '../orders/fees';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import type { MockTipServer } from '../tips/server';

/**
 * Guidance (proposed): announcement cards, the seller checklist and explainers. Release modules
 * ship as "a switch and an announcement" (spec Part 4): an announcement or an optional checklist
 * item exists only while its flag is on. All text and every number come from here.
 */

type Db = { dismissed: Record<string, true> };

export type MockGuidanceServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  earnings: MockEarningsServer;
  bundles: MockBundleServer;
  tips: MockTipServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });

type AnnouncementDef = Omit<Announcement, 'id'> & {
  id: string;
  flag: string;
  sellersOnly: boolean;
};

const ANNOUNCEMENTS: AnnouncementDef[] = [
  {
    id: 'ann_r1_tips',
    flag: 'tips',
    sellersOnly: true,
    placement: 'store_dashboard',
    title: 'Tips are here',
    body: 'Fans can now say thanks with a tip from your store page. Turn tips on and add a thank-you note.',
    actionLabel: 'Set up tips',
    actionTarget: 'tip_settings',
  },
  {
    id: 'ann_r1_bundles',
    flag: 'bundles',
    sellersOnly: true,
    placement: 'store_dashboard',
    title: 'Sell your products as a bundle',
    body: 'Put two or more of your products together at one price. Buyers see what they save.',
    actionLabel: 'Make a bundle',
    actionTarget: 'new_bundle',
  },
  {
    id: 'ann_r1_pwyw',
    flag: 'payWhatYouWant',
    sellersOnly: true,
    placement: 'product_editor',
    title: 'Try pay what you want',
    body: 'Set a minimum and a suggested price, and let buyers choose what to pay.',
    actionLabel: 'How it works',
    actionTarget: 'explainer_pay_what_you_want',
  },
];

function freshDb(): Db {
  return { dismissed: {} };
}

export class MockGuidanceServer {
  private db: Db = freshDb();
  private loaded: Promise<void> | null = null;
  private flagSource: (flag: string) => boolean;

  constructor(private readonly options: MockGuidanceServerOptions) {
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...freshDb(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = freshDb();
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock guidance could not be saved'));
  }

  async reset() {
    this.db = freshDb();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  // ── Announcements ─────────────────────────────────────────────────────────

  /** GET /v1/announcements?placement= : at most one card, only for flags that are on. */
  async list(
    authorization: string | undefined,
    placement: string | null,
  ): Promise<MockResult<AnnouncementPage>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const places: AnnouncementPlacement[] = [
      'home',
      'store_dashboard',
      'product_editor',
      'store_page',
    ];
    if (!places.includes(placement as AnnouncementPlacement)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown placement.');
    }
    const isSeller = user.roles.includes('seller');
    const card = ANNOUNCEMENTS.find(
      (a) =>
        a.placement === placement &&
        this.flagSource(a.flag) &&
        (!a.sellersOnly || isSeller) &&
        !this.db.dismissed[`${user.id}:${a.id}`],
    );
    const data = card
      ? [
          {
            id: card.id,
            placement: card.placement,
            title: card.title,
            body: card.body,
            actionLabel: card.actionLabel,
            actionTarget: card.actionTarget,
          },
        ]
      : [];
    return ok({ data, nextCursor: null });
  }

  /** POST /v1/announcements/{id}/dismiss */
  async dismiss(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (!ANNOUNCEMENTS.some((a) => a.id === id)) return err(404, 'NOT_FOUND', 'Not found.');
    this.db.dismissed[`${user.id}:${id}`] = true;
    await this.persist();
    return { status: 204, body: null };
  }

  // ── Seller checklist ──────────────────────────────────────────────────────

  /** GET /v1/me/seller-checklist */
  async checklist(authorization: string | undefined): Promise<MockResult<SellerChecklist>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (!user.roles.includes('seller')) {
      return err(403, 'NOT_SELLER', 'Start selling first.');
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    const mine = store
      ? (await this.options.products.allRecords()).filter((p) => p.storeSlug === store.slug)
      : [];
    const items: SellerChecklistItem[] = [
      {
        key: 'first_product',
        title: 'Add your first product',
        body: 'Upload something you made and put it on sale.',
        done: mine.some((p) => p.state === 'live'),
        optional: false,
        target: 'new_product',
      },
      {
        key: 'payout_account',
        title: 'Add a payout account',
        body: 'Tell us where to send your earnings.',
        done: !!(await this.options.earnings.adminPayoutAccount(user.id)),
        optional: false,
        target: 'payout_account',
      },
    ];
    if (this.flagSource('tips') && store) {
      items.push({
        key: 'tips',
        title: 'Add a tip button',
        body: 'Let fans support you with a tip from your store page.',
        done: (await this.options.tips.stillOpen(store.slug)) === true,
        optional: true,
        target: 'tip_settings',
      });
    }
    if (this.flagSource('payWhatYouWant')) {
      items.push({
        key: 'pay_what_you_want',
        title: 'Try pay what you want',
        body: 'Let buyers choose what to pay, from a minimum you set.',
        done: mine.some((p) => p.pricingMode === 'pwyw'),
        optional: true,
        target: 'explainer_pay_what_you_want',
      });
    }
    if (this.flagSource('bundles') && store) {
      const bundles = await this.options.bundles.listMine(authorization);
      const count = bundles.status === 200 ? (bundles.body as { data: unknown[] }).data.length : 0;
      items.push({
        key: 'bundles',
        title: 'Make your first bundle',
        body: 'Sell two or more of your products together at one price.',
        done: count > 0,
        optional: true,
        target: 'new_bundle',
      });
    }
    const required = items.filter((i) => !i.optional);
    const done = required.filter((i) => i.done).length;
    return ok({
      items,
      progressLabel: `${done} of ${required.length} done`,
      complete: done === required.length,
    });
  }

  // ── Explainers ────────────────────────────────────────────────────────────

  private preview(priceKobo: number, fee: number, label: string) {
    return {
      price: money(priceKobo),
      fee: money(fee),
      youReceive: money(priceKobo - fee),
      label,
    };
  }

  /** GET /v1/explainers/{key}: 404 while its flag is off. */
  async explainer(key: string): Promise<MockResult<Explainer>> {
    const notFound = err(404, 'NOT_FOUND', 'We couldn’t find that.');
    switch (key as ExplainerKey) {
      case 'pay_what_you_want':
        if (!this.flagSource('payWhatYouWant')) return notFound;
        return ok({
          key: 'pay_what_you_want',
          title: 'Pay what you want',
          sections: [
            {
              heading: 'How it works',
              body: 'You set a minimum (at least ₦100) and a suggested price. Buyers see your suggestion first and can pay more or less, but never below the minimum.',
            },
            {
              heading: 'What you receive',
              body: 'Our fee is 5% + ₦10 of what the buyer actually pays. The example below is for someone paying ₦1,500.',
            },
            {
              heading: 'Good to know',
              body: 'Refunds are for the amount the buyer paid. Pay-what-you-want products can’t go in a bundle.',
            },
          ],
          example: this.preview(150_000, platformFeeKobo(150_000), '5% + ₦10 per sale'),
        });
      case 'bundles':
        if (!this.flagSource('bundles')) return notFound;
        return ok({
          key: 'bundles',
          title: 'Bundles',
          sections: [
            {
              heading: 'How it works',
              body: 'Pick two or more of your live products and set one price. We show buyers what the items are worth on their own and how much they save.',
            },
            {
              heading: 'If a buyer already owns some items',
              body: 'They see it before they pay, and the bundle price stays the same. If they own everything, they can’t buy it again.',
            },
            {
              heading: 'What you receive',
              body: 'Our fee is 5% + ₦10 of the bundle price. The example below is for a ₦6,000 bundle.',
            },
          ],
          example: this.preview(600_000, platformFeeKobo(600_000), '5% + ₦10 per sale'),
        });
      case 'tips_and_fees':
        if (!this.flagSource('tips')) return notFound;
        return ok({
          key: 'tips_and_fees',
          title: 'Tips and fees',
          sections: [
            {
              heading: 'How tips work',
              body: 'Fans tip from your store page, from ₦100. They choose public (their first name can appear in Top Supporters, never the amount) or private (only you see it).',
            },
            {
              heading: 'What you receive',
              body: 'For now our fee on tips is the same as on sales: 5% + ₦10 of each tip. This may change. The example below is for a ₦1,000 tip.',
            },
            {
              heading: 'In your earnings',
              body: 'Tips show in Earnings with their own icon and follow the same payout schedule as sales.',
            },
          ],
          example: this.preview(100_000, tipFeeKobo(100_000), '5% + ₦10 per tip'),
        });
      default:
        return notFound;
    }
  }
}
