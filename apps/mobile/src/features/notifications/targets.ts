import type { NotificationTarget } from '@nexa/api-contract';
import { router, type Href } from 'expo-router';

import { refreshStudentVerification } from '@/features/campus/use-student-verification';
import { handleOrderUpdate } from '@/features/checkout/open-orders';

const TYPES: NotificationTarget['type'][] = [
  'order',
  'dispute',
  'earnings',
  'sale',
  'payout',
  'library',
  'store',
  'inbox',
  'conversation',
  'tip',
  'setup',
  'referrals',
  'ambassador',
  'import',
  'subscription',
  'post',
  'channel',
  'inventory',
  'product',
  'physical_sale',
  'earner',
  'challenge',
  'reward',
  'review',
  'my_review',
  'review_order',
  'badges',
  'campaign',
  'my_campaign',
  'campaign_queue',
  'submission',
  'social_accounts',
  'brand',
  'service_sale',
  'student_verification',
  'event',
  'ticket',
  'ticket_transfer',
  'my_event',
  'event_door',
];

/** Where a notification's target opens. Anything unknown or incomplete opens the inbox (/notifications). */
export function hrefFor(target: unknown): Href {
  const t = (target ?? {}) as Partial<NotificationTarget>;
  const id = typeof t.id === 'string' && t.id ? encodeURIComponent(t.id) : null;
  if (!t.type || !TYPES.includes(t.type)) return '/notifications';
  switch (t.type) {
    case 'order':
      return id ? `/orders/${id}` : '/orders';
    case 'dispute':
      return id ? `/disputes/${id}` : '/disputes';
    case 'earnings':
      return '/seller/earnings';
    case 'sale':
      return id ? `/seller/earnings/${id}` : '/seller/earnings';
    case 'payout':
      return id ? `/seller/payout-history/${id}` : '/seller/payout-history';
    case 'library':
      return id ? `/library/${id}` : '/library';
    case 'conversation':
      return id ? `/chat/${id}` : '/messages';
    case 'store':
      return id ? `/store/${id}?src=notification` : '/notifications';
    case 'tip':
      // R1: "New tip" opens the tip (the id is the tip's order id).
      return id ? (`/seller/tips/${id}` as Href) : '/seller/earnings';
    case 'setup':
      return id ? `/seller/products/${id}` : '/store';
    case 'referrals':
      return '/account/refer';
    case 'ambassador':
      return '/account/ambassador';
    case 'import':
      // R2: "Your import is ready" opens its report.
      return id ? (`/seller/imports/${id}` as Href) : ('/seller/imports' as Href);
    case 'subscription':
      // R3: renewal failed, grace ending, lapsed… open Manage (asked fresh from the server).
      return id ? (`/memberships/${id}` as Href) : '/library';
    case 'post':
      // R3: "New post from…": the post, asked again on open (it may be locked by then).
      return id ? (`/posts/${id}` as Href) : '/notifications';
    case 'channel':
      // R3: a broadcast message: the creator's read-only channel (id = store slug).
      return id ? (`/channels/${id}` as Href) : '/messages';
    case 'inventory':
      // R4: low or out of stock: the stock row (null opens the Inventory list).
      return id ? (`/seller/inventory/${id}` as Href) : ('/seller/inventory' as Href);
    case 'product': {
      // R4: back in stock (id = "storeSlug/productSlug").
      const [store, product] = typeof t.id === 'string' ? t.id.split('/') : [];
      return store && product
        ? (`/product/${encodeURIComponent(store)}/${encodeURIComponent(product)}` as Href)
        : '/notifications';
    }
    case 'physical_sale':
      // R5: a new physical order, the accept reminder, money released: the seller's order.
      return id ? (`/seller/orders/${id}` as Href) : ('/seller/orders' as Href);
    case 'earner':
      // R12: "You're Gold": the Earner screen (the full-screen moment shows over it once).
      return '/seller/earner' as Href;
    case 'challenge':
      return id ? (`/seller/challenges/${id}` as Href) : ('/seller/challenges' as Href);
    case 'reward':
      return id ? (`/seller/rewards/${id}` as Href) : ('/seller/rewards' as Href);
    case 'review':
      // R11: "New review" for the seller: the review with the reply box.
      return id ? (`/seller/reviews/${id}` as Href) : ('/seller/reviews' as Href);
    case 'my_review':
      // R11: "The seller replied": the buyer's own reviews.
      return '/account/reviews' as Href;
    case 'review_order':
      // R11: "How was it?": My reviews opens the review sheet for that order.
      return id ? (`/account/reviews?write=${id}` as Href) : ('/account/reviews' as Href);
    case 'badges':
      // R11: badge awarded, approved, or removed: the seller's Badges screen.
      return '/seller/badges' as Href;
    case 'campaign':
      // R14: a campaign, as clippers see it.
      return id ? (`/campaigns/${id}` as Href) : ('/campaigns' as Href);
    case 'my_campaign':
      // R14: reviewed, live, low budget, ended: the owner's dashboard.
      return id ? (`/seller/campaigns/${id}` as Href) : ('/seller/campaigns' as Href);
    case 'campaign_queue':
      // R14: "New post to review", and the reminder before Nexa decides.
      return id ? (`/seller/campaigns/${id}/review` as Href) : ('/seller/campaigns' as Href);
    case 'submission':
      return id ? (`/campaigns/posts/${id}` as Href) : ('/campaigns/posts' as Href);
    case 'social_accounts':
      return '/campaigns/accounts' as Href;
    case 'brand':
      // R14: Nexa's answer on a brand account.
      return '/campaigns/brand' as Href;
    case 'service_sale':
      // R9: a new service order, the brief, changes, money released: the seller's order.
      return id ? (`/seller/services/${id}` as Href) : ('/seller/services' as Href);
    case 'student_verification':
      // R7: a person decided on the student ID: the status, and what to do next.
      return '/account/student-verification' as Href;
    case 'event':
      return id ? (`/events/${id}` as Href) : ('/events' as Href);
    case 'ticket':
      // R15: "You're going", the day before, a few hours before.
      return id ? (`/tickets/${id}` as Href) : ('/tickets' as Href);
    case 'ticket_transfer':
      // R15: someone is sending you a ticket, or took yours.
      return id ? (`/ticket-transfers/${id}` as Href) : ('/tickets' as Href);
    case 'my_event':
      // R15: reviewed, a sale, sold out: the organiser's own page.
      return id ? (`/seller/events/${id}` as Href) : ('/seller/events' as Href);
    case 'event_door':
      // R15: a helper invite, or two people on one ticket.
      return id ? (`/tickets/door/${id}` as Href) : ('/tickets/door' as Href);
    default:
      return '/notifications';
  }
}

/** Opens a target. An order also asks the server again (the F6 hook). */
export function openTarget(target: unknown) {
  const t = (target ?? {}) as Partial<NotificationTarget>;
  if (t.type === 'order' && typeof t.id === 'string') void handleOrderUpdate(t.id, { quiet: true });
  if (t.type === 'student_verification') refreshStudentVerification();
  router.push(hrefFor(target));
}
