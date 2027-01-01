/** Seller fast path text (onboarding Phase 3). Propose changes as a list for the owner. */
export const launchCopy = {
  title: 'Launch your store in 5 minutes',
  steps: ['Your store', 'Your first product', 'Share'] as const,
  finishLater: 'Finish later',
  finishLaterSaved: 'Saved. Pick up where you stopped from the setup guide on Home.',
  pick: {
    title: 'What will you sell first?',
    subtitle: 'Pick the closest one. You can sell other things later.',
    ideas: 'Need ideas?',
    // R2, only while `imports` is on.
    moving: 'Moving from another platform? Import a CSV',
    agreementError: 'Accept the seller agreement to carry on.',
  },
  ideas: {
    title: 'Ideas to start with',
    subtitle: 'Things people in Nigeria already buy. Tap one to start with it.',
    all: 'All',
    empty: 'No ideas for this category yet. Try All.',
    use: 'Use this idea',
  },
  store: {
    title: 'Your store',
    subtitle: 'Your shop window and your link. You can add photos later.',
    continue: 'Save and continue',
  },
  checklist: {
    title: 'Set up your store',
    completeTitle: 'Your store is all set',
    completeBody: 'Everything’s done. Your first payout is next.',
    showAll: 'Show all steps',
    showLess: 'Show fewer',
    dismiss: 'Hide the setup guide',
    hidden: 'Setup guide hidden. Bring it back from Profile any time.',
    profileRow: 'Show setup guide',
    profileRowBody: 'Your store setup steps on Home',
    done: 'Done',
    items: {
      account: { title: 'Create your account', why: '', action: '' },
      store: {
        title: 'Set up your store',
        why: 'Your shop window and your link.',
        action: 'Continue setup',
      },
      product: {
        title: 'Publish your first product',
        why: 'Something to sell.',
        action: 'Add a product',
      },
      share: {
        title: 'Share your store link',
        why: 'Most first sales come from your own contacts.',
        action: 'Share',
      },
      bank: {
        title: 'Add your bank account',
        why: 'So we can pay out what you earn.',
        action: 'Add bank account',
      },
      alerts: { title: 'Turn on sale alerts', why: 'Know the moment you sell.', action: 'Turn on' },
      verify: {
        title: 'Verify your identity',
        /** {limit} is the server's amount. */
        why: 'Raise your payout limit above {limit}.',
        whyNoLimit: 'Raise your payout limit.',
        action: 'Verify',
      },
      first_sale: {
        title: 'Get your first sale',
        why: 'Share again: it’s the fastest way.',
        action: 'Share',
      },
      // R1: optional items the server adds only while their flag is on.
      tips: {
        title: 'Add a tip button (optional)',
        why: 'Let fans support you with a tip from your store page.',
        action: 'Set up tips',
      },
      pay_what_you_want: {
        title: 'Try pay what you want (optional)',
        why: 'Let buyers choose what to pay, from a minimum you set.',
        action: 'Choose a product',
      },
      bundles: {
        title: 'Make your first bundle (optional)',
        why: 'Sell two or more of your products together at one price.',
        action: 'Make a bundle',
      },
      // R2: optional, only while `imports` is on.
      import_products: {
        title: 'Bring your products from another platform (optional)',
        why: 'Upload a CSV and your listings arrive as drafts.',
        action: 'Import products',
      },
      // R3: optional, only while `memberships` is on.
      first_campaign: {
        title: 'Run your first campaign (optional)',
        why: 'Pay creators to post about what you sell.',
        action: 'Start a campaign',
      },
      membership_tier: {
        title: 'Create your first membership tier (optional)',
        why: 'Fans pay monthly for posts, files and updates only members see.',
        action: 'Create a tier',
      },
      // R9: optional, only while `services` is on.
      first_event: {
        title: 'Host your first event (optional)',
        why: 'Sell tickets, or give them away. People show a QR code at the door.',
        action: 'Plan an event',
      },
      first_service: {
        title: 'Offer your first service (optional)',
        why: 'Get paid for your work: design, tutoring, hair, writing and more.',
        action: 'Offer a service',
      },
      // R7: optional, only while `studentMarketplace` is on, for sellers who said they're students.
      student_verify: {
        title: 'Verify your student status (optional)',
        why: 'Get the student badge and show up first for buyers on your campus.',
        action: 'Verify',
      },
      // R8: optional, only while `referrals` is on.
      invite: {
        title: 'Invite a seller (optional)',
        why: 'Earn a share of Nexa’s fee when they sell.',
        action: 'Refer and earn',
      },
    },
  },
  share: {
    title: 'Share it',
    tipsTitle: 'Where sharing works best',
    done: 'Done',
  },
} as const;
