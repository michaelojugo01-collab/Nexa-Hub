import type { DataExport } from '@nexa/api-contract';

/** F13 privacy and data wording. Consent titles, deletion facts and blockers come from the server. */
export const copy = {
  consents: {
    title: 'Your data choices',
    profileSubtitle: 'Marketing and personalisation',
    howFeedWorks: 'How your feed works',
    intro:
      'Choose how we use your data beyond running your account. You can change these at any time.',
    updated: (date: string) => `Last changed ${date}`,
    saved: 'Saved',
    error: 'We couldn’t load your choices.',
    saveFailed: 'We couldn’t save that. Try again.',
    policy: 'Read the privacy policy',
  },
  export: {
    title: 'Export my data',
    intro:
      'Get a copy of your profile, orders, purchases and messages. We prepare it in the background.',
    request: 'Request my data',
    status: {
      none: '',
      pending: 'Preparing',
      ready: 'Ready',
      expired: 'Link expired',
    } satisfies Record<DataExport['status'], string>,
    pending: 'We’re preparing your data. This page updates when it’s ready.',
    ready: (until: string) => `Your data is ready. The download link works until ${until}.`,
    download: 'Download and share',
    downloading: 'Getting your file…',
    expired: 'The download link has expired. Request a new copy.',
    requestAgain: 'Request a new copy',
    downloadFailed: 'The link expired. Request a new copy.',
    offline: 'You’re offline. Try again when you’re connected.',
  },
  delete: {
    title: 'Delete account',
    beforeYouGo: 'Before you go',
    waiting: (days: number) =>
      `Your account is deactivated straight away and permanently deleted after ${days} days. You can cancel any time before then.`,
    deleted: 'What we delete',
    kept: 'What we keep',
    blocked: 'Finish these first',
    blockedBody: 'You can delete your account once these are done.',
    fix: 'Go there',
    exportTip: 'Tip: export your data first from Profile → Export my data.',
    continue: 'Continue',
    typeTitle: 'Type DELETE to confirm',
    typeLabel: 'Confirmation',
    confirm: 'Delete my account',
    confirmHint: 'Asks for a code, then deactivates your account and signs you out',
    back: 'Back',
    otpTitle: 'Confirm it’s you',
    otpBody: (sentTo: string) => `Enter the code we sent to ${sentTo} to delete your account.`,
    otpChecking: 'Checking your code…',
    otpResend: 'Resend code',
    otpResendIn: (time: string) => `Resend in ${time}`,
    deleting: 'Deleting your account…',
    offline: 'You’re offline. Your account has not been deleted.',
    error: 'We couldn’t load the details.',
  },
  banner: {
    body: (date: string) => `Your account will be deleted on ${date}.`,
    cancel: 'Cancel deletion',
    cancelled: 'Deletion cancelled. Welcome back!',
  },
} as const;
