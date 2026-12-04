/**
 * F13: every identity check goes through this one interface on the SERVER. The vendor is not
 * chosen yet (Smile Identity, Dojah, Prembly, or the payment provider's checks); each would be
 * one class implementing it. The app never talks to a vendor and has no vendor SDK.
 *
 * The vendor compares the name and date of birth it is given with its record (the usual
 * "Basic KYC" shape). Whether a number is already linked to another Nexa account is OUR check,
 * not the vendor's.
 */
export type IdentityCheckInput = {
  idType: 'bvn' | 'nin';
  /** 11 digits. Never logged, never stored in full by the caller. */
  number: string;
  /** YYYY-MM-DD. */
  dateOfBirth: string;
  /** The name we expect: the payout account's name, else the profile name. */
  fullName: string;
};

export type IdentityCheckResult =
  | { status: 'found'; nameMatch: boolean; dobMatch: boolean; nameOnRecord: string }
  | { status: 'not_found' }
  /** The vendor could not decide (e.g. a partial name match): a person reviews it. */
  | { status: 'needs_review'; nameOnRecord: string }
  /** The vendor is down or timed out. Not the user's fault: not counted as an attempt. */
  | { status: 'unavailable' };

export interface IdentityVerifier {
  /** Shown to admins on a KYC case (e.g. "Smile Identity"). */
  readonly name: string;
  check(input: IdentityCheckInput): Promise<IdentityCheckResult>;
}

/**
 * Test numbers for the mock vendor (both BVN and NIN). Any other 11 digits: not found.
 * 22200000005 is "found" here; our own registry links it to another account.
 */
export const MOCK_ID_NUMBERS = {
  verified: '22200000001',
  nameMismatch: '22200000002',
  dobMismatch: '22200000003',
  invalid: '22200000004',
  alreadyUsed: '22200000005',
  vendorDown: '22200000006',
  manualReview: '22200000007',
} as const;

export class MockIdentityVerifier implements IdentityVerifier {
  readonly name = 'Mock vendor';

  async check(input: IdentityCheckInput): Promise<IdentityCheckResult> {
    const onRecord = input.fullName.toUpperCase();
    switch (input.number) {
      case MOCK_ID_NUMBERS.verified:
      case MOCK_ID_NUMBERS.alreadyUsed:
        return { status: 'found', nameMatch: true, dobMatch: true, nameOnRecord: onRecord };
      case MOCK_ID_NUMBERS.nameMismatch:
        return {
          status: 'found',
          nameMatch: false,
          dobMatch: true,
          nameOnRecord: 'OLUWASEUN BELLO',
        };
      case MOCK_ID_NUMBERS.dobMismatch:
        return { status: 'found', nameMatch: true, dobMatch: false, nameOnRecord: onRecord };
      case MOCK_ID_NUMBERS.vendorDown:
        return { status: 'unavailable' };
      case MOCK_ID_NUMBERS.manualReview:
        return { status: 'needs_review', nameOnRecord: `${onRecord.split(' ')[0] ?? ''} N.` };
      default:
        return { status: 'not_found' };
    }
  }
}
