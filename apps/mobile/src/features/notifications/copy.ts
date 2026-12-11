import type { NotificationCategory, NotificationChannel } from '@nexa/api-contract';

/** Every word of the notifications module (F9). Notification text itself comes from the server. */
export const copy = {
  categories: {
    sales: { title: 'Sales', body: 'New sales and earnings' },
    orders: { title: 'Orders', body: 'Your purchases and receipts' },
    payouts: { title: 'Payouts', body: 'Money sent to your bank' },
    disputes: { title: 'Refunds and disputes', body: 'Refund requests and their outcome' },
    security: { title: 'Security', body: 'New sign-ins and bank account changes' },
    updates: { title: 'Updates', body: 'Setup reminders, posts, reviews and levels' },
    messages: { title: 'Messages', body: 'New chat messages' },
  } satisfies Record<NotificationCategory, { title: string; body: string }>,
  channels: {
    push: 'Push',
    in_app: 'Inbox',
    email: 'Email',
    sms: 'SMS',
  } satisfies Record<NotificationChannel, string>,
  inbox: {
    title: 'Notifications',
    bell: 'Notifications',
    bellUnread: (n: number) => (n === 1 ? '1 unread notification' : `${n} unread notifications`),
    markAll: 'Mark all as read',
    today: 'Today',
    yesterday: 'Yesterday',
    earlier: 'Earlier',
    emptyTitle: 'No notifications yet',
    emptyBody: 'Sales, orders and replies show up here.',
    error: 'We couldn’t load your notifications.',
    stale: 'Couldn’t refresh your notifications.',
    unread: 'Unread',
    settings: 'Notification settings',
  },
  softAsk: {
    first_purchase: {
      title: 'Know when your order is ready',
      body: 'Get a notification when a purchase is in your library, and about refunds.',
    },
    first_sale: {
      title: 'Know the moment you make a sale',
      body: 'Get a notification for every sale and when your payout is on its way.',
    },
    sale_alerts: {
      title: 'Turn on sale alerts',
      body: 'Get a notification for every sale and when your payout is on its way.',
    },
    yes: 'Turn on notifications',
    no: 'Not now',
  },
  prefs: {
    title: 'Notifications',
    profileSubtitle: 'What we tell you, and how',
    offTitle: 'Notifications are off on this phone',
    offBody: 'Turn them on in your phone’s settings to get alerts.',
    offAction: 'Open settings',
    hideAmounts: 'Hide amounts and previews',
    hideAmountsBody: 'Sale and payout amounts and message text won’t show on your lock screen.',
    locked: 'Always on',
    error: 'We couldn’t load your notification settings.',
    saveFailed: 'Couldn’t save that change. It’s back as it was.',
  },
  common: { retry: 'Try again' },
} as const;
