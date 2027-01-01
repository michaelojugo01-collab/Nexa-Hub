import { CAMPAIGN_RULES } from '../campaigns/rules';
import { EVENT_RULES } from '../events/rules';
import { CAMPUS_SAFETY_TIPS, ORIGINAL_WORK_RULE } from '../campus/data';
import {
  DEVICE_REMOVAL_COOLDOWN_DAYS,
  LIBRARY_DEVICE_LIMIT,
  PRODUCT_MIN_PRICE_KOBO,
  STOCK_RESERVATION_MS,
  RETURN_WINDOW_DAYS,
  EARNER_LEVELS,
  R1_MIN_AMOUNT_KOBO,
  type Announcement,
  type Explainers,
  type RuleLine,
} from '@nexa/api-contract';

import { REFERRAL_ATTACH_WINDOW_DAYS, REFERRAL_COMMISSION_PERCENT } from '../referrals/rules';
import { ATTRIBUTION_WINDOW_MS, CLICK_REPEAT_MS } from '../attribution/server';
import { REFUND_WINDOW_DAYS, SELLER_RESPONSE_HOURS } from '../disputes/server';
import { platformFeeKobo, TIP_FEE_LABEL, tipFeeKobo } from '../orders/fees';
import {
  ACCOUNT_CHANGE_HOLD_HOURS,
  DIGITAL_HOLD_DAYS,
  FEE_LABEL,
  MINIMUM_PAYOUT_KOBO,
  TIER0_PAYOUT_LIMIT_KOBO,
  TIER1_MONTHLY_LIMIT_KOBO,
} from '../earnings/server';
import {
  AUTO_RELEASE_MS,
  AUTO_RELEASE_NOTICE_MS,
  HOUR,
  LATE_CANCEL_AFTER_MS,
  REVISION_DAYS,
} from '../services/rules';
import {
  CARD_RETRY_DAYS,
  GRACE_DAYS,
  MAX_LIVE_TIERS,
  REMINDER_DAYS_BEFORE,
  TIER_MIN_PRICE_KOBO,
} from '../memberships/rules';
import { FEED_MAX_PER_SELLER, FEWER_FROM_SELLER } from '../discovery/config';

/**
 * The teaching text (PROPOSED, onboarding Phase 4): explainers, guides, the "How buying works"
 * sheet and the guidance tips. Written once here, with the server's own numbers filled in, so
 * the app never states a policy of its own. Draft copy for the owner to edit.
 */

const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export const EXPLAINERS_VERSION = '2026-12-23';

/** Rules with no constant of their own elsewhere in the mock. */
const REPLACED_FILE_DAYS = 30;
const RIGHTS_TAKEDOWN_HOURS = 48;
const DAYS_LEFT_BASIS = 28;

/** "For someone paying ₦1,500, our fee is ₦85 and you receive ₦1,415." (the server's maths) */
function example(lead: string, priceKobo: number, feeKobo: number) {
  return `${lead} ${naira(priceKobo)}, our fee is ${naira(feeKobo)} and you receive ${naira(priceKobo - feeKobo)}.`;
}

/** R1 explainers, each only while its release flag is on (so a flag that is off leaves no trace). */
function releaseExplainers(flagOn: (flag: string) => boolean): Explainers['explainers'] {
  const out: Explainers['explainers'] = [];
  if (flagOn('payWhatYouWant')) {
    out.push({
      id: 'pay_what_you_want',
      title: 'Pay what you want',
      paragraphs: [
        `You set a minimum (at least ${naira(R1_MIN_AMOUNT_KOBO)}) and a suggested price. Buyers see your suggestion first and can pay more or less, but never below the minimum.`,
        `Our fee is ${FEE_LABEL} of what the buyer actually pays. ${example('For someone paying', 150_000, platformFeeKobo(150_000))}`,
        'Refunds are for the amount the buyer paid. Pay-what-you-want products can’t go in a bundle.',
      ],
    });
  }
  if (flagOn('bundles')) {
    out.push({
      id: 'bundles',
      title: 'Bundles',
      paragraphs: [
        'Pick two or more of your live products and set one price. We show buyers what the items are worth on their own and how much they save.',
        'If a buyer already owns some items, they see it before they pay, and the bundle price stays the same. If they own everything, they can’t buy it again.',
        `Our fee is ${FEE_LABEL} of the bundle price. ${example('For a bundle of', 600_000, platformFeeKobo(600_000))}`,
      ],
    });
  }
  if (flagOn('services')) {
    const approve = `${AUTO_RELEASE_MS / HOUR} hours`;
    out.push(
      {
        id: 'service_escrow',
        title: 'How escrow works',
        paragraphs: [
          'Your money is held until you approve the work.',
          'When a buyer orders a service, Nexa holds the payment. The seller sees it as “In escrow” in Earnings, and it can’t be paid out yet.',
          `The money goes to the seller when the buyer approves the delivery, or ${approve} after the delivery if the buyer doesn’t respond.`,
          `If the seller is more than ${LATE_CANCEL_AFTER_MS / HOUR} hours late and hasn’t delivered, the buyer can cancel for a full refund.`,
        ],
      },
      {
        id: 'service_approval',
        title: `${AUTO_RELEASE_MS / HOUR}-hour approval`,
        paragraphs: [
          `After each delivery the buyer has ${approve} to check the work, then approve it or ask for changes.`,
          `If they do nothing, the order approves itself and the seller is paid. We remind the buyer ${AUTO_RELEASE_NOTICE_MS / HOUR} hours before.`,
          'Asking for changes stops the clock. It starts again with the next delivery.',
        ],
      },
      {
        id: 'service_revisions',
        title: 'Rounds of changes',
        paragraphs: [
          'Each package says how many times the buyer can ask for changes after a delivery.',
          `Changes are due in ${days(REVISION_DAYS)}, or sooner if the package’s delivery time is shorter.`,
          'When none are left, the buyer can still approve the work or add a note.',
        ],
      },
    );
  }
  if (flagOn('earnerLevels')) {
    const line = (key: 'silver' | 'gold' | 'platinum') =>
      naira(EARNER_LEVELS.find((l) => l.key === key)!.thresholdKobo!);
    out.push({
      id: 'earner_levels',
      title: 'How levels work',
      paragraphs: [
        `Bronze comes with your first completed sale. Silver is ${line('silver')} in completed sales, Gold is ${line('gold')} and Platinum is ${line('platinum')}.`,
        `A sale is complete when its ${DIGITAL_HOLD_DAYS}-day hold ends. An item you deliver is complete when the buyer confirms it. We count what buyers paid for the items, before our fee and without delivery.`,
        'Refunds lower your total, but you keep your level. Sales between linked accounts, like two accounts on one phone, don’t count.',
        'Other people see your level, never how much you’ve sold.',
      ],
    });
  }
  if (flagOn('earnerLeaderboards')) {
    out.push({
      id: 'leaderboard_privacy',
      title: 'What people see',
      paragraphs: [
        'Leaderboards rank sellers by completed sales in a month. People see your rank, store name and level.',
        'Your sales figures are hidden unless you choose to show them. When they’re hidden, nobody else gets the number.',
        'You can also leave leaderboards altogether. That covers past months and challenge results too.',
      ],
    });
  }
  if (flagOn('challenges')) {
    out.push({
      id: 'challenges',
      title: 'How challenges work',
      paragraphs: [
        'Join a challenge and your completed sales count from its start date, even if you join later.',
        'Refunded orders and sales between linked accounts don’t count.',
        'Winners are confirmed when the challenge ends. We tell you here and in your notifications.',
      ],
    });
  }
  if (flagOn('airdrops')) {
    out.push({
      id: 'airdrops',
      title: 'What is an airdrop?',
      paragraphs: [
        'An airdrop is money Nexa sends you, for example for winning a challenge. There’s no fee.',
        'It goes straight to your available earnings and is paid out with your next payout.',
        'It isn’t a sale, so it doesn’t count toward your level, leaderboards or challenges.',
      ],
    });
  }
  if (flagOn('memberships')) {
    const retries = CARD_RETRY_DAYS.map((d) => `day ${d}`).join(' and ');
    out.push(
      {
        id: 'membership_renewals',
        title: 'How memberships renew',
        paragraphs: [
          `A membership renews every month on the day you joined. We remind you ${days(REMINDER_DAYS_BEFORE)} before.`,
          `Paying by card: we charge your card on the renewal day. If it doesn’t go through, we try again on ${retries} after, and you can tap Pay now any time.`,
          'Paying by bank transfer: we send you a Pay now reminder on the renewal day.',
          'Cancel any time. You keep access until the end of the month you paid for.',
        ],
      },
      {
        id: 'grace_period',
        title: 'Grace period',
        paragraphs: [
          `If a renewal payment doesn’t go through, you keep access for ${days(GRACE_DAYS)} while you sort it out.`,
          `If it’s still not paid after ${days(GRACE_DAYS)}, the membership ends and members-only posts lock straight away. You can re-join any time.`,
        ],
      },
      {
        id: 'drip_content',
        title: 'Drip content',
        paragraphs: [
          'Some posts unlock a set number of days after you join, like lessons in a course.',
          'The days count from when your current membership started. If it ends and you re-join, they count again from the new start.',
          'A locked post shows the date it unlocks for you.',
        ],
      },
    );
  }
  if (flagOn('events')) {
    const r = EVENT_RULES;
    out.push(
      {
        id: 'event_money',
        title: 'How ticket money works',
        paragraphs: [
          'Buyers pay the price they see. Nexa’s fee, 5% + ₦10 per order, comes from your side. Free tickets have no fee.',
          `We keep the money safe until ${r.holdHours} hours after the event, so people can be refunded if something goes wrong. Then it goes to your Earnings.`,
          'If you cancel, everyone gets all their money back.',
          ...(flagOn('eventEarlyPayouts')
            ? [
                `Organisers with a track record can have up to ${r.earlyPercent}% before the event. If it’s cancelled, that money comes back from their other earnings.`,
              ]
            : []),
        ],
      },
      {
        id: 'event_refund_policies',
        title: 'Refund policies',
        paragraphs: [
          'Each event has one policy, and buyers see it before they pay: no refunds, refunds until 7 days before, or refunds until 24 hours before.',
          'Whatever the policy, a cancelled event is always refunded in full.',
          `If the date or the place changes, you can have your money back for ${r.changeRefundDays} days.`,
          'It can’t be made stricter after tickets are sold.',
        ],
      },
    );
    out.push({
      id: 'event_offline_check_in',
      title: 'Checking in guests offline',
      paragraphs: [
        'Download the guest list while you have network. It stays locked on your phone, and the phone can then tell a real ticket from a fake one without internet.',
        'Your scans are sent when the network is back. If two phones let the same ticket in, the first one counts and you get an alert.',
        'Download it again close to the start: tickets can be sent to someone else or refunded until then.',
        `The list is deleted from the phone ${r.packHoursAfter} hours after the event. Only you and the helpers you choose can open it.`,
      ],
    });
    if (flagOn('eventTransfers'))
      out.push({
        id: 'ticket_transfers',
        title: 'Sending a ticket to someone',
        paragraphs: [
          'It’s free. Send it to a Nexa username, or to a phone number if they’re new here.',
          'Your QR code stops working as soon as you send it. They get a new one when they accept.',
          `They have ${r.transferHours} hours to accept. After that, or if you cancel, the ticket is yours again.`,
          'Only take a ticket from someone you know, inside Nexa. A screenshot of a QR code can’t be trusted.',
        ],
      });
  }
  if (flagOn('campaigns')) {
    const r = CAMPAIGN_RULES;
    out.push(
      {
        id: 'campaign_payments',
        title: 'How clipping pays',
        paragraphs: [
          'The owner pays the whole budget before a campaign goes live, and Nexa holds it. When your post is approved, the most it can earn is kept aside for you.',
          `Your views lock ${r.viewWindowDays} days after you post. Nexa checks the count, then your earnings wait ${r.holdDays} days and go out with the next weekly payout.`,
          'You get the full rate you see. Nexa’s fee is paid by the owner, on top of the budget.',
        ],
      },
      {
        id: 'views_lock',
        title: 'Why views lock',
        paragraphs: [
          `Views keep changing, so we count them once, ${r.viewWindowDays} days after you post. That number is what you’re paid for.`,
          'Until then the count you see is an estimate. It can go down, for example when a platform removes fake views.',
          'Keep the post up and public until Nexa has checked it. A deleted or private post earns nothing.',
          `After the lock you can add a screenshot of your insights, within ${r.insightsHours} hours. It helps the person who checks.`,
        ],
      },
      {
        id: 'campaign_settlement',
        title: 'When a campaign ends',
        paragraphs: [
          'New posts stop. Posts you already approved are still counted and paid, so nobody loses work they did.',
          'Then the budget nobody earned goes back the way you paid, with the fee for that part.',
          'You can end a campaign early at any time. It can’t be started again.',
        ],
      },
      {
        id: 'ugc_licence',
        title: 'The content licence',
        paragraphs: [
          'You still own the video you make. The licence says what the campaign’s owner may do with it, and for how long.',
          'You read and accept it once, before you join your first campaign. If it changes, we ask again.',
          'Only use music, footage and people you have permission to use.',
        ],
      },
    );
  }
  if (flagOn('studentMarketplace')) {
    // R7 (PROPOSED copy, not final).
    out.push(
      {
        id: 'student_badge',
        title: 'The student badge',
        paragraphs: [
          'A seller gets the badge after we check they study at that campus, with a school email code or a student ID our team reviews.',
          'It lasts 12 months. Sellers re-check once a year, and the badge goes away if a check is turned down or runs out.',
          'The badge shows the campus, never the seller’s school email, hostel or room.',
        ],
      },
      {
        id: 'original_work',
        title: 'The original-work rule',
        paragraphs: [
          ORIGINAL_WORK_RULE,
          'Notes, guides and past questions you made or have the right to share are welcome.',
          'Writing assignments, projects or theses for others, and selling exam questions or “expo”, aren’t allowed. Listings like that are refused or sent to our team.',
        ],
      },
      {
        id: 'campus_safety',
        title: 'Staying safe on campus',
        paragraphs: [
          ...CAMPUS_SAFETY_TIPS,
          'Pay only in the app. For services, booking and paying always happen on Nexa, never on WhatsApp.',
        ],
      },
    );
  }
  if (flagOn('forYouFeed')) {
    out.push({
      id: 'feed',
      title: 'How your feed works',
      paragraphs: [
        'For You is put together by simple rules, not by people watching you. Each item gets a score from how new it is, how well it’s selling, its rating, how trustworthy the seller is and, if you allow it, how well it matches what you like.',
        'What you like comes from the interests you chose, the stores you follow and the kinds of things you look at on Nexa. Turn off Personalised recommendations in Privacy and data and you get popular and new items instead.',
        `To keep things varied, you see at most ${FEED_MAX_PER_SELLER} items from one seller on each page.`,
        `Items marked Featured were picked by the Nexa team. Nobody can pay to be in your feed without it being labelled.`,
        `Not interested hides an item for good. Show fewer cuts how often you see that seller or kind of item${FEWER_FROM_SELLER < 1 ? ' for 30 days' : ''}. You can undo either straight away.`,
      ],
    });
  }
  if (flagOn('reviews')) {
    out.push({
      id: 'reviews',
      title: 'How reviews work',
      paragraphs: [
        'Only people who bought something can review it, once per order, after the order is complete. Every review shows “Verified purchase”.',
        'A refunded order can’t be reviewed, and a review is hidden if its order is refunded later.',
        'Sellers can reply once and report a review, but they can never edit or delete it. Nobody is paid or rewarded for a review.',
        'The rating is worked out by Nexa from all published reviews and updates within a minute. It shows once a product has 3 reviews.',
      ],
    });
  }
  if (flagOn('sellerBadges')) {
    out.push({
      id: 'verified_badge',
      title: 'How to get the Verified badge',
      paragraphs: [
        'Verified means Nexa checked this seller’s identity and track record. Each night we check your identity, how long you’ve been on Nexa, your completed sales, your disputes and any strikes. Your Badges screen shows the exact numbers and how close you are.',
        'When everything is met, our team reviews the store and approves the badge. It can be removed if the criteria stop being met.',
        '“100+ sold” is given automatically once you have enough completed sales.',
      ],
    });
  }
  if (flagOn('tips')) {
    out.push({
      id: 'tips_and_fees',
      title: 'Tips and fees',
      paragraphs: [
        `Fans tip from your store page, from ${naira(R1_MIN_AMOUNT_KOBO)}. They choose public (their first name can appear in Top supporters, never the amount) or private (only you see it).`,
        `For now our fee on tips is the same as on sales: ${TIP_FEE_LABEL}. This may change. ${example('For a tip of', 100_000, tipFeeKobo(100_000))}`,
        'Tips show in Earnings with their own icon and follow the same payout schedule as sales.',
      ],
    });
  }
  return out;
}

/** R15: what an organiser should know before moving an event or writing to its guests. */
function eventRules(): RuleLine[] {
  const r = EVENT_RULES;
  return [
    {
      id: 'event_no_date',
      text: `Tickets stay valid, and guests can have their money back while they wait. With no new date after ${r.postponeDays} days, the event is cancelled and everyone is refunded.`,
    },
    {
      id: 'event_new_date',
      text: `The new date has to be at least ${r.postponeNoticeHours} hours from now. Tickets stay valid, and guests can have their money back for ${r.changeRefundDays} days.`,
    },
    {
      id: 'event_messages',
      text: `Up to ${r.messagesPerDay} messages a day. Guests can’t reply.`,
    },
  ];
}

/** Rules the app shows next to its forms and buttons, with the server's own numbers. */
function ruleLines(flagOn: (flag: string) => boolean): RuleLine[] {
  const minutes = (ms: number) => `${ms / 60_000} minutes`;
  return [
    { id: 'min_price', text: `${naira(PRODUCT_MIN_PRICE_KOBO)} or more` },
    {
      id: 'membership_tiers',
      text: `You can have up to ${MAX_LIVE_TIERS}, from ${naira(TIER_MIN_PRICE_KOBO)} a month.`,
    },
    {
      id: 'membership_price',
      text: `Monthly. The lowest is ${naira(TIER_MIN_PRICE_KOBO)}.`,
    },
    {
      id: 'attribution',
      text: `Orders, units and revenue are exact: from orders made within ${days(ATTRIBUTION_WINDOW_MS / 86_400_000)} of opening a link. The last link opened counts.`,
    },
    {
      id: 'clicks',
      text: `Clicks are estimated: repeat opens within ${minutes(CLICK_REPEAT_MS)} count once.`,
    },
    ...(flagOn('events') ? eventRules() : []),
    { id: 'seller_answer', text: `The seller has ${SELLER_RESPONSE_HOURS} hours to answer.` },
    {
      id: 'payout_pause',
      text: `After a change, payouts pause for ${ACCOUNT_CHANGE_HOLD_HOURS} hours to protect you if someone else got into your account.`,
    },
    { id: 'device_limit', text: `Up to ${LIBRARY_DEVICE_LIMIT} devices per item` },
    {
      id: 'device_removal',
      text: `You can remove one device every ${days(DEVICE_REMOVAL_COOLDOWN_DAYS)}.`,
    },
    {
      id: 'stock_hold',
      text: `They come back after ${minutes(STOCK_RESERVATION_MS)} if the buyer doesn’t pay.`,
    },
    {
      id: 'file_replaced',
      text: `The old one stays available to them for ${days(REPLACED_FILE_DAYS)}.`,
    },
    {
      id: 'rights_takedown',
      text: `Nexa Hub removes content within ${RIGHTS_TAKEDOWN_HOURS} hours of a valid claim.`,
    },
    { id: 'days_left', text: `Days left use your sales in the last ${days(DAYS_LEFT_BASIS)}.` },
  ];
}

export function explainers(flagOn: (flag: string) => boolean = () => false): Explainers {
  const min = naira(MINIMUM_PAYOUT_KOBO);
  const hold = days(DIGITAL_HOLD_DAYS);
  const window = days(REFUND_WINDOW_DAYS);
  const release = releaseExplainers(flagOn);
  return {
    // The text changes with the release flags, so the version does too.
    version: release.length
      ? `${EXPLAINERS_VERSION}+${release.map((e) => e.id).join('+')}`
      : EXPLAINERS_VERSION,
    rules: ruleLines(flagOn),
    explainers: [
      ...release,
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
    // R5 Part B: "How buying things works", before the first physical buy (null while off).
    physicalTrustSheet: flagOn('physicalOrders')
      ? {
          title: 'How buying things works',
          points: [
            {
              id: 'held',
              title: 'Your money is held',
              body: 'The seller is paid only after you confirm you got your order, or a few days after it’s delivered.',
            },
            {
              id: 'track',
              title: 'Follow your order',
              body: 'See when it’s accepted, packed and on its way. The seller has 24 hours to accept, or you’re refunded in full.',
            },
            {
              id: 'return',
              title: `${RETURN_WINDOW_DAYS} days to return it`,
              body: 'Wrong item, damaged or not as described? Ask for a return with photos. The seller pays to get it back.',
            },
            {
              id: 'help',
              title: 'Nexa steps in',
              body: 'If it never arrives, or you and the seller don’t agree, report a problem and Nexa decides.',
            },
          ],
          action: 'Got it, continue',
        }
      : null,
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
      ...(flagOn('referrals')
        ? [
            {
              id: 'refer_and_earn',
              title: 'Refer and earn',
              summary: 'Bring sellers to Nexa and earn part of our fee when they sell.',
              steps: [
                'Share your link or code from Profile → Refer and earn.',
                `Your friend adds the code when they join, or within ${days(REFERRAL_ATTACH_WINDOW_DAYS)}. It can’t be changed later.`,
                `You earn ${REFERRAL_COMMISSION_PERCENT}% of the percentage part of Nexa’s fee each time they sell a product, bundle${flagOn('services') ? ', service' : ''} or physical item, or a member pays them. ${flagOn('services') ? 'A service counts once its money is released to the seller. ' : ''}Tips and delivery don’t count. If a sale is refunded, that earning is taken back.`,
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
    action: { label: 'See the list', href: '/leaderboards?tab=referrers' },
  },
  {
    id: 'ann-tips',
    flag: 'tips',
    screen: 'store_tab',
    title: 'Tips are here',
    body: 'Fans can now say thanks with a tip from your store page. Turn tips on and add a thank-you note.',
    action: { label: 'Set up tips', href: '/seller/tips' },
  },
  {
    id: 'ann-bundles',
    flag: 'bundles',
    screen: 'my_bundles',
    title: 'Sell your products as a bundle',
    body: 'Put two or more of your products together at one price. Buyers see what they save.',
    action: null,
  },
  {
    id: 'ann-pwyw',
    flag: 'payWhatYouWant',
    screen: 'product_editor',
    title: 'Try pay what you want',
    body: 'Set a minimum and a suggested price, and let buyers choose what to pay.',
    action: null,
  },
  {
    id: 'ann-earner-levels',
    flag: 'earnerLevels',
    screen: 'store_tab',
    title: 'Earner levels are here',
    body: 'Your completed sales now earn you a level, from Bronze to Platinum. See yours and share your Earner card.',
    action: { label: 'See my level', href: '/seller/earner' },
  },
  {
    id: 'ann-earner-leaderboards',
    flag: 'earnerLeaderboards',
    screen: 'discover',
    title: 'Leaderboards are here',
    body: 'See the top earners this month. If you sell, your sales figures stay hidden unless you show them.',
    action: { label: 'See leaderboards', href: '/leaderboards' },
  },
  {
    id: 'ann-events',
    flag: 'events',
    screen: 'discover',
    title: 'Events are here',
    body: 'Find something to do, get your ticket and show the code at the door. It works without internet.',
    action: { label: 'See events', href: '/events' },
  },
  {
    id: 'ann-events-organiser',
    flag: 'events',
    screen: 'store_tab',
    title: 'Sell tickets on Nexa',
    body: 'Free or paid, in person or online. Create your event in a few steps.',
    action: { label: 'Create an event', href: '/seller/events' },
  },
  {
    id: 'ann-campaigns',
    flag: 'campaigns',
    screen: 'discover',
    title: 'Get paid to post',
    body: 'Clip someone’s content or make your own video, and earn for the views you bring. Every budget is paid before a campaign starts.',
    action: { label: 'See campaigns', href: '/campaigns' },
  },
  {
    id: 'ann-campaigns-owner',
    flag: 'campaigns',
    screen: 'store_tab',
    title: 'Get people posting about you',
    body: 'Set a budget and a rate. Creators post, you approve, and you never pay more than your budget.',
    action: { label: 'Start a campaign', href: '/seller/campaigns' },
  },
  {
    id: 'ann-challenges',
    flag: 'challenges',
    screen: 'store_tab',
    title: 'Challenges are here',
    body: 'Join one, make your sales and win. Your progress updates by itself.',
    action: { label: 'See challenges', href: '/seller/challenges' },
  },
  {
    id: 'ann-rewards',
    flag: 'rewards',
    screen: 'challenges',
    title: 'Win an Earner hoodie',
    body: 'Some challenges now come with a hoodie. Win one, pick your size and we send it to you.',
    action: null,
  },
  {
    id: 'ann-airdrops',
    flag: 'airdrops',
    screen: 'earnings',
    title: 'Airdrops can land here',
    body: 'Sometimes Nexa sends sellers money, for example for winning a challenge. It shows here as an airdrop.',
    action: null,
  },
  {
    id: 'ann-memberships',
    flag: 'memberships',
    screen: 'store_tab',
    title: 'Memberships are here',
    body: 'Offer monthly tiers: fans pay each month for posts, files and updates only members see.',
    action: { label: 'Create a tier', href: '/seller/memberships' },
  },
  {
    id: 'ann-broadcast',
    flag: 'broadcast',
    screen: 'messages',
    title: 'Updates from creators you support',
    body: 'When you join a creator’s membership, their updates show under Creators. Read them any time; nobody can reply.',
    action: null,
  },
  {
    id: 'ann-services',
    flag: 'services',
    screen: 'store_tab',
    title: 'You can sell services now',
    body: 'Offer your work in packages. Nexa holds the buyer’s payment until they approve what you deliver.',
    action: { label: 'Offer a service', href: '/seller/products/new?q=service' },
  },
  {
    id: 'ann-for-you',
    flag: 'forYouFeed',
    screen: 'home',
    title: 'A feed just for you',
    body: 'Scroll down on Home for things picked around what you like. Tap ⋯ on any item to see why it’s there or to see less like it.',
    action: null,
  },
  {
    id: 'ann-collections',
    flag: 'featuredCollections',
    screen: 'discover',
    title: 'Featured collections',
    body: 'Hand-picked sets from the Nexa team, like back-to-school guides and gifts under ₦5,000.',
    action: null,
  },
  {
    id: 'ann-reviews',
    flag: 'reviews',
    screen: 'library',
    title: 'Reviews are here',
    body: 'Tell others what you thought of things you bought. Only buyers can review, once per order.',
    action: { label: 'My reviews', href: '/account/reviews' },
  },
  {
    id: 'ann-seller-reviews',
    flag: 'reviews',
    screen: 'store_tab',
    title: 'Buyers can now review',
    body: 'Reviews from verified buyers show on your products and store. You can reply once to each.',
    action: { label: 'See reviews', href: '/seller/reviews' },
  },
  {
    id: 'ann-badges',
    flag: 'sellerBadges',
    screen: 'store_tab',
    title: 'Earn the Verified badge',
    body: 'See what Nexa checks for Verified and 100+ sold, and how close you are.',
    action: { label: 'See my badges', href: '/seller/badges' },
  },
  {
    id: 'ann-leaderboards',
    flag: 'leaderboards',
    screen: 'leaderboards',
    title: 'Top creators this week',
    body: 'See who’s selling most and what’s trending. Sellers can choose to stay off leaderboards any time.',
    action: null,
  },
  {
    id: 'ann-student',
    flag: 'studentMarketplace',
    screen: 'discover',
    title: 'The student marketplace',
    body: 'Notes, books, thrift and services from students, starting with your campus.',
    action: { label: 'Open the marketplace', href: '/student-marketplace' },
  },
];
