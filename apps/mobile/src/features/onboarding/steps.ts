import type { OnboardingIntent } from '@nexa/api-contract';

/**
 * Onboarding screens after the account is verified: intent → name and username, then
 * interests for anyone who buys. Sellers go on to their store (the fast path, Phase 3).
 */
export function asksInterests(intent: OnboardingIntent | null | undefined) {
  return intent !== 'sell';
}

export function stepsFor(intent: OnboardingIntent | null | undefined) {
  return asksInterests(intent) ? 3 : 2;
}
