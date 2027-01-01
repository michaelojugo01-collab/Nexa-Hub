import type { LegalDocumentId, LegalSection } from '@nexa/api-contract';

/**
 * F13: PLACEHOLDER legal text. The lawyer has not delivered yet: every document is `draft`
 * and says so in its own words too. The real text replaces these on the server only; the app
 * never contains legal text.
 */
export type LegalVersion = {
  version: number;
  effectiveDate: string;
  draft: boolean;
  changeSummary: string | null;
  sections: LegalSection[];
};

const placeholder = (what: string): LegalSection => ({
  heading: null,
  paragraphs: [
    `PLACEHOLDER. This is not the real ${what}. Nexa Hub’s lawyer is writing it. Until then this text only shows where the document will appear and how it is laid out.`,
  ],
});

export const LEGAL_TITLES: Record<LegalDocumentId, string> = {
  terms: 'Terms of service',
  privacy: 'Privacy policy',
  seller_agreement: 'Seller agreement',
  prohibited_items: 'Prohibited items policy',
  campaign_terms: 'Campaign terms',
  ugc_licence: 'UGC content licence',
  referral_terms: 'Referral programme terms',
  event_organiser_terms: 'Event organiser terms',
  ticket_terms: 'Ticket terms',
};

/** R14: accepted before launching or joining a campaign; hidden while `campaigns` is off. */
export const CAMPAIGN_DOCUMENTS: LegalDocumentId[] = ['campaign_terms', 'ugc_licence'];

/** R15: before a first event, and before a first ticket; hidden while `events` is off. */
export const ORGANISER_DOCUMENTS: LegalDocumentId[] = ['event_organiser_terms'];
export const TICKET_DOCUMENTS: LegalDocumentId[] = ['ticket_terms'];

/** Everyone accepts these; sellers also accept SELLER_DOCUMENTS. */
export const ACCOUNT_DOCUMENTS: LegalDocumentId[] = ['terms', 'privacy'];
export const SELLER_DOCUMENTS: LegalDocumentId[] = ['seller_agreement', 'prohibited_items'];

export const LEGAL_V1: Record<LegalDocumentId, LegalVersion> = {
  event_organiser_terms: {
    version: 1,
    effectiveDate: '2027-01-01',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('event organiser terms'),
      {
        heading: '1. Your event',
        paragraphs: [
          'Placeholder: describing it truthfully, permits and safety, what may not be promoted, Nexa’s review.',
        ],
      },
      {
        heading: '2. Ticket money',
        paragraphs: [
          'Placeholder: Nexa’s fee, keeping the money until after the event, early payouts, and what happens if an event is cancelled.',
        ],
      },
      {
        heading: '3. People who come',
        paragraphs: [
          'Placeholder: using names, answers and shared contact details only for this event (NDPA 2023).',
        ],
      },
    ],
  },
  ticket_terms: {
    version: 1,
    effectiveDate: '2027-01-01',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('ticket terms'),
      {
        heading: '1. Who runs the event',
        paragraphs: ['Placeholder: the organiser runs the event; what Nexa does and doesn’t do.'],
      },
      {
        heading: '2. Refunds and changes',
        paragraphs: [
          'Placeholder: the event’s refund policy, and a full refund if the event is cancelled.',
        ],
      },
      {
        heading: '3. Your ticket',
        paragraphs: [
          'Placeholder: one entry per ticket, free transfers, no resale, age limits at the door.',
        ],
      },
    ],
  },
  campaign_terms: {
    version: 1,
    effectiveDate: '2026-12-22',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('campaign terms'),
      {
        heading: '1. If you run a campaign',
        paragraphs: [
          'Placeholder: paying the budget and the fee up front, Nexa’s review, deciding on posts in time, what happens to unused budget.',
        ],
      },
      {
        heading: '2. If you post for a campaign',
        paragraphs: [
          'Placeholder: your own account only, following the brief, keeping the post up until views lock, no bought views, when you are paid.',
        ],
      },
      {
        heading: '3. Telling people it’s an ad',
        paragraphs: [
          'Placeholder: labelling paid posts (#ad, the platform’s paid-partnership label) and any rule of the advertising regulator. A question for the lawyer.',
        ],
      },
      {
        heading: '4. Disputes and fraud',
        paragraphs: ['Placeholder: how Nexa decides, and what happens with fake views.'],
      },
    ],
  },
  ugc_licence: {
    version: 1,
    effectiveDate: '2026-12-22',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('UGC content licence'),
      {
        heading: '1. What the owner may do',
        paragraphs: [
          'Placeholder (suggested): use approved videos on its own channels and in paid ads, worldwide, for 12 months, not exclusively.',
        ],
      },
      {
        heading: '2. What stays yours',
        paragraphs: [
          'Placeholder (suggested): you keep ownership. No resale and no AI training. Only approved videos are covered.',
        ],
      },
    ],
  },
  terms: {
    version: 1,
    effectiveDate: '2026-12-01',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('terms of service'),
      {
        heading: '1. Who we are',
        paragraphs: ['Placeholder: who runs Nexa Hub and how to contact us.'],
      },
      {
        heading: '2. Your account',
        paragraphs: [
          'Placeholder: signing in with your phone number, keeping your account safe, the minimum age (a question for the lawyer).',
        ],
      },
      {
        heading: '3. Buying digital products',
        paragraphs: ['Placeholder: what you get when you buy, how access works, refunds.'],
      },
      {
        heading: '4. Ending your account',
        paragraphs: ['Placeholder: deleting your account and what we keep by law.'],
      },
    ],
  },
  privacy: {
    version: 1,
    effectiveDate: '2026-12-01',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('privacy policy'),
      {
        heading: '1. What we collect',
        paragraphs: [
          'Placeholder: your phone number, profile, orders, and (for sellers) bank account and identity checks.',
        ],
      },
      {
        heading: '2. Why we use it',
        paragraphs: ['Placeholder: running the service, payments, safety, the law (NDPA 2023).'],
      },
      {
        heading: '3. Your rights',
        paragraphs: [
          'Placeholder: getting a copy of your data, correcting it, deleting your account, changing your consents.',
        ],
      },
    ],
  },
  seller_agreement: {
    version: 1,
    effectiveDate: '2026-12-01',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('seller agreement'),
      {
        heading: '1. Selling on Nexa Hub',
        paragraphs: ['Placeholder: what you may sell, fees, payouts and identity checks.'],
      },
      {
        heading: '2. Refunds and disputes',
        paragraphs: ['Placeholder: when buyers get refunds and how disputes are decided.'],
      },
    ],
  },
  prohibited_items: {
    version: 1,
    effectiveDate: '2026-12-01',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('prohibited items policy'),
      {
        heading: 'What you can’t sell',
        paragraphs: [
          'Placeholder: the categories the owner approves (the admin panel’s list is still a placeholder too).',
        ],
      },
    ],
  }, // R8 (proposed): accepted before the first share, not at sign-up.
  referral_terms: {
    version: 1,
    effectiveDate: '2026-12-21',
    draft: true,
    changeSummary: null,
    sections: [
      placeholder('referral programme terms'),
      {
        heading: '1. How referrals work',
        paragraphs: [
          'Placeholder: who can refer, what counts as a referral, when a referral earning is paid and when it is reversed.',
        ],
      },
      {
        heading: '2. Fair use',
        paragraphs: [
          'Placeholder: referring yourself, duplicate accounts and other abuse, and what Nexa does about them.',
        ],
      },
    ],
  },
};

/** Dev settings → Legal → "Publish v2": a new version that everyone must accept again. */
export function nextVersion(previous: LegalVersion, effectiveDate: string): LegalVersion {
  return {
    ...previous,
    version: previous.version + 1,
    effectiveDate,
    changeSummary:
      'Placeholder change: we explain how refunds of digital products work in more detail.',
    sections: [
      ...previous.sections,
      {
        heading: `What changed in version ${previous.version + 1}`,
        paragraphs: ['Placeholder: a new section to show how a changed document looks.'],
      },
    ],
  };
}
