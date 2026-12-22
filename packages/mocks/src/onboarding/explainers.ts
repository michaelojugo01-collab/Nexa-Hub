import { PRODUCT_MIN_PRICE_KOBO, type Announcement, type Explainers } from '@nexa/api-contract';

import { REFERRAL_ATTACH_WINDOW_DAYS, REFERRAL_COMMISSION_PERCENT } from '../referrals/rules';
import { REFUND_WINDOW_DAYS } from '../disputes/server';
import {
  DIGITAL_HOLD_DAYS,
  FEE_LABEL,
  MINIMUM_PAYOUT_KOBO,
  TIER0_PAYOUT_LIMIT_KOBO,
  TIER1_MONTHLY_LIMIT_KOBO,
} from '../earnings/server';

/**
 * The teaching text (PROPOSED, onboarding Phase 4): explainers, guides, the "How buying works"
 * sheet and the guidance tips. Written once here, with the server's own numbers filled in, so
 * the app never states a policy of its own. Draft copy for the owner to edit.
 */

const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export const EXPLAINERS_VERSION = '2026-12-11';

/** `referrals`: the Refer and earn guide shows only while that module is on (R8). */
export function explainers({ referrals = false } = {}): Explainers {
  const min = naira(MINIMUM_PAYOUT_KOBO);
  const hold = days(DIGITAL_HOLD_DAYS);
  const window = days(REFUND_WINDOW_DAYS);
  return {
    version: EXPLAINERS_VERSION,
    explainers: [
      {
        id: 'fee',
        title: 'The Nexa fee',
        paragraphs: [
          `Nexa takes ${FEE_LABEL} from each sale. Listing products and opening a store are free.`,
          'The fee is taken when the sale happens; what you see in Earnings is already after it.',
        ],
      },
      {
        id: 'earnings_pending',
        title: 'Pending and available',
        paragraphs: [
          `New sales are pending for ${hold}, in case the buyer has a problem with the order.`,
          'After that they become available and go out with your next payout. Each sale shows its own date.',
        ],
      },
      {
        id: 'payouts',
        title: 'How payouts work',
        paragraphs: [
          'Available money is paid to your bank account every Monday morning.',
          `A payout goes out once you have at least ${min} available; smaller amounts wait for the next week.`,
        ],
      },
      {
        id: 'refunds',
        title: 'Refunds and disputes',
        paragraphs: [
          `A buyer can ask for a refund within ${window} if something is wrong and they haven't used most of it.`,
          'The seller answers first. If they can’t agree, Nexa looks at the order and decides. Refunds are always the full price.',
        ],
      },
      {
        id: 'tiers',
        title: 'Identity and payout limits',
        paragraphs: [
          `Without verifying, you can be paid up to ${naira(TIER0_PAYOUT_LIMIT_KOBO)} in total.`,
          `Verify with your BVN or NIN to be paid up to ${naira(TIER1_MONTHLY_LIMIT_KOBO)} a month, and send ID documents for review to remove the limit.`,
        ],
      },
      {
        id: 'estimated',
        title: '“Estimated” numbers',
        paragraphs: [
          'Some numbers, like views from outside the app, are estimates: close, but not exact.',
          'Money is never estimated. Sales, fees and payouts always match Earnings to the kobo.',
        ],
      },
      {
        id: 'visibility',
        title: 'Public and unlisted',
        paragraphs: [
          'Public products show on your store, in search and on Discover.',
          'Unlisted products only open from their link: good for a private group or a class.',
        ],
      },
      {
        id: 'watermark',
        title: 'Why files are watermarked',
        paragraphs: [
          'PDFs carry the buyer’s details in small print, which discourages sharing them around.',
          'It doesn’t stop screenshots, but it makes a leaked copy easy to trace.',
        ],
      },
    ],
    trustSheet: {
      title: 'How buying works',
      points: [
        {
          id: 'pay',
          title: 'Pay securely',
          body: 'By card, bank transfer or USSD, through our payment partner. Nexa never sees your card.',
        },
        {
          id: 'library',
          title: 'Open it straight away',
          body: 'Your purchase appears in your Library as soon as payment is confirmed.',
        },
        {
          id: 'refund',
          title: `${window} to ask for a refund`,
          body: 'If something is wrong with it, ask from the order. Refunds are the full price.',
        },
        {
          id: 'help',
          title: 'Help when you need it',
          body: 'Message the seller, or report a problem from the order in three taps.',
        },
      ],
      action: 'Got it, continue',
    },
    guides: [
      {
        id: 'sell_first_product',
        title: 'How to sell your first product',
        summary: 'From nothing to a live product and a link to share, in about five minutes.',
        steps: [
          'Store tab → Launch your store. Pick what you’ll sell first.',
          'Check your store name and link, then Save and continue.',
          `Add a title, a price (at least ${naira(PRODUCT_MIN_PRICE_KOBO)}) and your file, then Publish.`,
          'Share the link on your WhatsApp status and in groups where people already ask about it.',
        ],
      },
      {
        id: 'buying',
        title: 'How buying works',
        summary: 'Pay once, open it in your Library, and get help if something is wrong.',
        steps: [
          'Tap Buy on a product and choose card, transfer or USSD.',
          'Once the payment is confirmed, the product is in your Library.',
          `Something wrong? Ask for a refund from the order within ${window}.`,
        ],
      },
      {
        id: 'payouts',
        title: 'How payouts work',
        summary: 'When your money becomes available and when it reaches your bank.',
        steps: [
          `Each sale is pending for ${hold}, then available.`,
          `Every Monday, available money from ${min} up is paid to your bank account.`,
          'Add or change your bank account from Earnings. Changing it needs a code by SMS.',
        ],
      },
      {
        id: 'refunds',
        title: 'How refunds work',
        summary: 'What buyers can ask for, and what happens next.',
        steps: [
          `Buyers can ask within ${window} if they haven’t used most of the product.`,
          'The seller accepts or explains. If there’s no agreement, Nexa decides.',
          'Refunds are always the full price.',
        ],
      },
      {
        id: 'verify',
        title: 'Verify your identity',
        summary: 'Why we ask, and how it raises your payout limit.',
        steps: [
          `Unverified sellers can be paid up to ${naira(TIER0_PAYOUT_LIMIT_KOBO)} in total.`,
          `Your BVN or NIN raises it to ${naira(TIER1_MONTHLY_LIMIT_KOBO)} a month.`,
          'Sending ID documents for review removes the limit. We never show your numbers again after checking.',
        ],
      },
      ...(referrals
        ? [
            {
              id: 'refer_and_earn',
              title: 'Refer and earn',
              summary: 'Bring sellers to Nexa and earn part of our fee when they sell.',
              steps: [
                'Share your link or code from Profile → Refer and earn.',
                `Your friend adds the code when they join, or within ${days(REFERRAL_ATTACH_WINDOW_DAYS)}. It can’t be changed later.`,
                `You earn ${REFERRAL_COMMISSION_PERCENT}% of the percentage part of Nexa’s fee on each of their sales. If a sale is refunded, that earning is taken back.`,
                'Referring yourself, or making extra accounts, doesn’t count.',
                'We check some referrals first. Their earnings are held until they’re approved.',
              ],
            },
          ]
        : []),
    ],
    tips: [
      {
        id: 'store-first-product',
        screen: 'store_tab',
        target: 'store-add-product',
        trigger: 'first_visit_no_products',
        kind: 'spotlight',
        audience: ['seller', 'new'],
        flag: null,
        text: 'Add your first product here.',
      },
      {
        id: 'share-whatsapp-status',
        screen: 'share_sheet',
        target: 'share-sheet-whatsapp',
        trigger: 'first_open',
        // Inside the share sheet, so inline (tips never float over a sheet).
        kind: 'inline',
        audience: ['seller'],
        flag: null,
        text: 'Post it on your WhatsApp status: it’s where most first buyers come from.',
      },
      {
        id: 'library-first-item',
        screen: 'library',
        target: 'library-first-item',
        trigger: 'first_item',
        kind: 'tooltip',
        audience: ['buyer'],
        flag: null,
        text: 'Your purchases live here. Open one any time.',
      },
      {
        id: 'earnings-pending',
        screen: 'earnings',
        target: 'earnings-pending',
        trigger: 'first_visit',
        kind: 'spotlight',
        audience: ['seller'],
        flag: null,
        text: 'Pending money becomes available on {date}. Tap the i to see how it works.',
      },
      {
        id: 'hide-amounts',
        screen: 'earnings',
        target: 'earnings-hide-amounts',
        trigger: 'second_visit',
        kind: 'tooltip',
        audience: ['seller'],
        flag: null,
        text: 'Tap the eye to hide amounts when others can see your screen.',
      },
      {
        id: 'analytics-estimated',
        screen: 'analytics',
        target: 'analytics-estimated',
        trigger: 'first_estimated',
        kind: 'tooltip',
        audience: ['seller'],
        flag: null,
        text: 'Estimated numbers are close but not exact. Money is always exact.',
      },
      {
        id: 'search-filters',
        screen: 'search',
        target: 'search-filters',
        trigger: 'results_10',
        kind: 'tooltip',
        audience: ['all'],
        flag: null,
        text: 'Narrow it down by type, price or category.',
      },
      {
        id: 'follow-store',
        screen: 'store_page',
        target: 'store-follow',
        trigger: 'second_store_not_following',
        kind: 'tooltip',
        audience: ['buyer'],
        flag: null,
        text: 'Follow to see their new products on Home.',
      },
      {
        id: 'notification-prefs',
        screen: 'notifications',
        target: 'notifications-prefs',
        trigger: 'items_3',
        kind: 'tooltip',
        audience: ['all'],
        flag: null,
        text: 'Choose what you hear about here.',
      },
      {
        id: 'messages-tab',
        screen: 'messages',
        target: 'tab-messages',
        trigger: 'until_first_open',
        kind: 'dot',
        audience: ['all'],
        flag: null,
        text: 'Chat with sellers and buyers here.',
      },
    ],
  };
}

/** One card per release module, shown while its flag is on (the app checks the flag). */
export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'ann-referrals',
    flag: 'referrals',
    screen: 'profile',
    title: 'Refer sellers and earn',
    body: 'Share your link. You earn part of Nexa’s fee each time a seller you bring makes a sale.',
    action: { label: 'See how it works', href: '/account/refer' },
  },
  {
    id: 'ann-ambassadors',
    flag: 'ambassadors',
    screen: 'profile',
    title: 'Nexa is on campus',
    body: 'Campus ambassadors help students open their first store. Look out for yours.',
    action: null,
  },
  {
    id: 'ann-top-referrers',
    flag: 'affiliateLeaderboard',
    screen: 'discover',
    title: 'Top referrers',
    body: 'See who brought the most new sellers to Nexa this month.',
    action: { label: 'See the list', href: '/account/leaderboard' },
  },
  {
    id: 'ann-tips',
    flag: 'tips',
    screen: 'store_tab',
    title: 'Buyers can now tip you',
    body: 'A tip button shows on your products. Tips arrive in Earnings like sales.',
    action: { label: 'See your earnings', href: '/seller/earnings' },
  },
  {
    id: 'ann-memberships',
    flag: 'memberships',
    screen: 'messages',
    title: 'Memberships are here',
    body: 'Follow a creator’s channel for drops and updates, right in Messages.',
    action: null,
  },
  {
    id: 'ann-leaderboards',
    flag: 'leaderboards',
    screen: 'discover',
    title: 'Top creators this week',
    body: 'See who’s selling most and what’s trending, on Discover.',
    action: null,
  },
  {
    id: 'ann-student',
    flag: 'studentMarketplace',
    screen: 'discover',
    title: 'The student marketplace',
    body: 'Notes, past questions and guides from students, for students.',
    action: { label: 'Browse exam prep', href: '/category/education' },
  },
];
