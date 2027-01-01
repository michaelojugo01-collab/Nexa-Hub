/** Why we ask a guest to sign up, by what they tapped. One line each, plain and warm. */
export type SignUpReason =
  | 'buy'
  | 'follow'
  | 'sell'
  | 'library'
  | 'messages'
  | 'profile'
  | 'restock'
  | 'report'
  | 'campaign'
  | 'ticket'
  | 'transfer';

export const guestCopy = {
  welcome: {
    lookAround: 'Look around first',
  },
  prompt: {
    create: 'Create an account',
    signIn: 'I already have an account',
    notNow: 'Not now',
    note: 'It takes about a minute with your phone number. We’ll bring you straight back here.',
  },
  reasons: {
    buy: {
      title: 'Create an account to buy',
      body: 'Your purchases open in your Library, on any phone you sign in on.',
    },
    follow: {
      title: 'Create an account to follow',
      body: 'Follow stores to see their new products on Home.',
    },
    sell: {
      title: 'Sell on Nexa',
      body: 'Create a free account to open your store. No approval needed.',
    },
    library: { title: 'Your Library', body: 'Everything you buy lives here. Sign in to see it.' },
    messages: {
      title: 'Messages',
      body: 'Chat with sellers and buyers. Sign in to see your messages.',
    },
    profile: { title: 'Your profile', body: 'Sign in to see your orders, settings and store.' },
    restock: {
      title: 'Create an account to be told',
      body: 'We’ll let you know when this item is back in stock.',
    },
    campaign: {
      title: 'Create an account to earn',
      body: 'Join campaigns, submit your posts and get paid for the views you bring.',
    },
    ticket: {
      title: 'Create an account to get tickets',
      body: 'Your tickets stay in the app, ready to show at the door.',
    },
    transfer: {
      title: 'Sign in to get your ticket',
      body: 'Use the phone number it was sent to.',
    },
    report: {
      title: 'Sign in to report',
      body: 'Reports come from accounts so our team can follow up with you.',
    },
  } satisfies Record<SignUpReason, { title: string; body: string }>,
  home: { signIn: 'Sign in' },
};
