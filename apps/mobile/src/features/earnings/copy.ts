import type {
  EarningsEntryType,
  EarningsStatus,
  NoPayoutReason,
  PayoutStatus,
} from '@nexa/api-contract';

/**
 * EVERY user-facing word of the earnings and payouts module (F7), in one place, so it can be
 * changed after the lawyer and Flutterwave answer Part 9 decision #1 (how funds are held and
 * paid out). Until then: neutral words only ("Earnings", "Available for payout", "Pending").
 * Never "wallet", "balance held by Nexa", "we keep your money" or similar.
 *
 * Amounts, dates, limits and reasons are not written here: they come from the server and are
 * passed in already formatted.
 */
export const copy = {
  earnings: {
    title: 'Earnings',
    available: 'Available for payout',
    pending: 'Pending',
    pendingFrom: (date: string) => `Available from ${date}`,
    pendingNone: 'Nothing pending',
    paidToDate: 'Paid to date',
    nextPayout: 'Next payout',
    nextPayoutOn: (date: string) => `On ${date}`,
    noPayout: 'No payout this week',
    hide: 'Hide amounts',
    show: 'Show amounts',
    hidden: '₦ ••••',
    feeNote: (label: string) => `Nexa fee: ${label} per sale, taken from each sale.`,
    links: {
      payouts: 'Payouts',
      statement: 'Statement',
      bank: 'Bank account',
      analytics: 'Analytics',
    },
    filters: { all: 'All', sale: 'Sales', tip: 'Tips', refund: 'Refunds', payout: 'Payouts' },
    emptyTitle: 'No sales yet',
    emptyBody:
      'Share your store so buyers can find you. Your sales show up here the moment they happen.',
    emptyAction: 'Share your store',
    emptyFilter: 'Nothing here yet',
    error: 'We couldn’t load your earnings.',
    offline: 'You’re offline. Connect to see your latest earnings.',
    stale: 'Couldn’t refresh your earnings.',
  },
  reasonActions: {
    no_payout_account: 'Add bank account',
    tier_limit: 'Verify your identity',
    frozen: 'Get help',
  } as Partial<Record<NoPayoutReason, string>>,
  reasonTitles: {
    below_minimum: 'Below the minimum payout',
    no_payout_account: 'Add a bank account to get paid',
    tier_limit: 'Payout limit reached',
    frozen: 'Payouts paused',
    payouts_disabled: 'Payouts paused for now',
    account_change_hold: 'New bank account: short safety wait',
    // R7: under-18 sellers (the server's payoutGuard carries the full explanation).
    adult_details_required: 'Payouts need an adult’s details',
  } satisfies Record<NoPayoutReason, string>,
  tier: {
    /** The tier is the server's; the app only picks the words for it. */
    notice: (tier: number, limit: string) =>
      tier === 0
        ? `You can receive up to ${limit} until you verify your identity.`
        : `You can receive up to ${limit} a month at your verification level. Add your documents to remove the limit.`,
    received: (received: string, limit: string) => `${received} of ${limit} received so far.`,
    action: (tier: number) => (tier === 0 ? 'Verify your identity' : 'Add documents'),
  },
  firstSale: {
    title: 'You made your first sale!',
    body: (product: string, buyer: string | null) =>
      buyer ? `${buyer} bought ${product}.` : `Someone bought ${product}.`,
    availableOn: (date: string) => `It’s available for payout from ${date}.`,
    payoutOn: (date: string) => `Expected payout: ${date}.`,
    dismiss: 'Got it',
  },
  // R12: a gift from Nexa, never called a sale.
  airdrop: {
    hidden: (reason: string) => `Nexa sent you money for ${reason}`,
    amount: 'Amount',
    from: 'From',
    nexa: 'Nexa Hub',
    dismiss: 'Got it',
  },
  entryTypes: {
    sale: 'Sale',
    tip: 'Tip',
    subscription: 'Membership',
    refund: 'Refund',
    reversal: 'Reversal',
    payout: 'Payout',
    adjustment: 'Adjustment',
    airdrop: 'Airdrop',
  } satisfies Record<EarningsEntryType, string>,
  entryStatus: {
    pending: 'Pending',
    available: 'Available',
    paid: 'Paid',
    on_hold: 'On hold',
  } satisfies Record<EarningsStatus, string>,
  row: {
    from: (buyer: string) => `from ${buyer}`,
    tipFrom: (buyer: string) => `Tip from ${buyer}`,
    payoutTo: (account: string) => `To ${account}`,
    fee: '− fee',
    equals: '=',
  },
  sale: {
    title: 'Sale',
    gross: 'Sale price',
    fee: 'Nexa fee',
    net: 'You get',
    status: 'Status',
    availableFrom: 'Available from',
    payout: 'Payout',
    payoutNone: 'Not in a payout yet',
    order: 'Order ID (for support)',
    buyer: 'Buyer',
    date: 'Date',
    notFound: 'We couldn’t find this entry.',
  },
  dashboard: {
    title: 'Earnings',
    body: 'Sales, fees, payouts and statements',
  },
  home: {
    title: 'Today',
    sales: (n: number) => (n === 1 ? '1 sale' : `${n} sales`),
    nextPayout: (date: string) => `Next payout ${date}`,
    open: 'See earnings',
  },
  payouts: {
    title: 'Payouts',
    empty: 'No payouts yet',
    emptyBody: 'Your weekly payouts show up here.',
    status: {
      scheduled: 'Scheduled',
      processing: 'Processing',
      paid: 'Paid',
      failed: 'Failed',
      retrying: 'Retrying',
      frozen: 'Frozen',
    } satisfies Record<PayoutStatus, string>,
    detailTitle: 'Payout',
    reference: 'Reference',
    account: 'Paid to',
    scheduled: 'Scheduled for',
    paidAt: 'Paid on',
    attempts: 'Attempts',
    covers: 'What this payout covers',
    help: 'Get help',
    helpTitle: 'Help with a payout',
    helpBody:
      'Support is coming soon. Keep the payout reference: we’ll ask for it. Your earnings stay recorded.',
  },
  bank: {
    title: 'Bank account',
    none: 'No bank account yet',
    noneBody: 'Add the account we should pay your earnings into. It must be in your name.',
    add: 'Add bank account',
    change: 'Change bank account',
    current: 'Payouts go to',
    heldUntil: (date: string) =>
      `For your safety, payouts are paused until ${date} after a bank account change.`,
    chooseBank: 'Choose your bank',
    searchBanks: 'Search banks',
    noBanks: 'No bank matches that.',
    number: 'Account number',
    numberHelp: '10 digits (NUBAN)',
    numberTooShort: (left: number) => (left === 1 ? '1 more digit' : `${left} more digits`),
    numberDigitsOnly: 'Numbers only',
    lookUp: 'Look up account',
    lookingUp: 'Checking with your bank…',
    confirmTitle: 'Is this your account?',
    confirmBody: 'We’ll send your payouts here.',
    confirmYes: 'Yes, this is my account',
    confirmNo: 'No, go back',
    warningAccept: 'I confirm this account is mine',
    blocked: 'This account can’t be used for payouts.',
    otpTitle: 'Confirm it’s you',
    otpBody: (sentTo: string) =>
      `Changing where we send your money is a security step. Enter the 6-digit code we sent to ${sentTo}.`,
    otpSending: 'Sending a code…',
    otpChecking: 'Checking your code…',
    otpResend: 'Resend code',
    otpResendIn: (time: string) => `Resend in ${time}`,
    saving: 'Saving…',
    savedTitle: 'Bank account saved',
    savedBody: 'Your payouts will go to this account.',
    done: 'Done',
    changeNotice:
      'After a change, payouts pause for 24 hours to protect you if someone else got into your account.',
  },
  statement: {
    title: 'Statement',
    range: 'Period',
    thisMonth: 'This month',
    lastMonth: 'Last month',
    custom: 'Custom',
    from: 'From (YYYY-MM-DD)',
    to: 'To (YYYY-MM-DD)',
    format: 'Format',
    pdf: 'PDF',
    csv: 'CSV (spreadsheet)',
    get: 'Get statement',
    preparing: 'Preparing your statement…',
    badDates: 'Enter dates as YYYY-MM-DD, with the start before the end.',
    note: 'The statement opens in your share sheet: save it, print it or send it to your accountant.',
  },
  common: {
    retry: 'Try again',
    back: 'Back',
    offline: 'You’re offline. Check your connection and try again.',
  },
} as const;
