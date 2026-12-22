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
  referral_terms: 'Referral programme terms',
};

/** Everyone accepts these; sellers also accept SELLER_DOCUMENTS. */
export const ACCOUNT_DOCUMENTS: LegalDocumentId[] = ['terms', 'privacy'];
export const SELLER_DOCUMENTS: LegalDocumentId[] = ['seller_agreement', 'prohibited_items'];

export const LEGAL_V1: Record<LegalDocumentId, LegalVersion> = {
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
