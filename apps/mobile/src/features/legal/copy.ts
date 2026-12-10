/**
 * F13: the app's own words AROUND legal documents (buttons, banners, errors). The legal text
 * itself is never in the app: it comes from GET /v1/legal/documents/{id}, with a version.
 */
export const copy = {
  draftBanner: 'DRAFT, pending legal review',
  draftBody: 'This text is a placeholder until our lawyer has reviewed it.',
  version: (v: number, date: string) => `Version ${v} · effective ${date}`,
  read: 'Read',
  readerError: 'We couldn’t load this document.',
  signup: {
    title: 'Before you start',
    body: 'Please read these, then tick the box to create your account.',
    tick: 'I have read and accept the Terms of service and Privacy policy.',
    continue: 'Create my account',
    restart: 'Start again',
  },
  seller: {
    tickAgreement: 'I have read and accept the Seller agreement.',
    tickProhibited: 'I have read and accept the Prohibited items policy.',
    loading: 'Loading the seller documents…',
    error: 'We couldn’t load the seller documents.',
  },
  gate: {
    title: 'We’ve updated our documents',
    body: 'Please read what changed and accept to keep using Nexa Hub.',
    newDocument: 'New for you',
    whatChanged: 'What changed',
    accept: 'Accept and continue',
    signOut: 'Sign out',
    back: 'Back',
  },
  list: {
    title: 'Legal',
    accepted: (v: number, date: string) => `You accepted version ${v} on ${date}`,
    notAccepted: 'Not accepted',
    error: 'We couldn’t load the documents.',
    profileSubtitle: 'Terms, privacy and seller policies',
  },
} as const;
