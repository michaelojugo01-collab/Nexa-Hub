import type { OnboardingIntent, WelcomeItemId } from '@nexa/api-contract';
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

type Icon = ComponentProps<typeof Ionicons>['name'];

/** Onboarding Phase 2 text (owner may change; propose edits as a list). */
export const onboardingCopy = {
  intent: {
    title: 'What brings you to Nexa?',
    subtitle: 'One tap. You can change it later in your profile.',
    options: [
      {
        id: 'buy',
        title: 'I want to buy',
        body: 'Find guides, courses, art and more from Nigerian creators.',
        icon: 'bag-handle-outline',
      },
      {
        id: 'sell',
        title: 'I want to sell',
        body: 'Open a free store and sell what you make or know.',
        icon: 'storefront-outline',
      },
      {
        id: 'both',
        title: 'Both',
        body: 'Shop and sell from one account.',
        icon: 'swap-horizontal-outline',
      },
    ] satisfies { id: OnboardingIntent; title: string; body: string; icon: Icon }[],
    student: 'I’m a student',
    referralLink: 'Have a referral or invite code?',
    referralLabel: 'Referral or invite code',
    referralHelper: 'Optional. Leave it empty if you don’t have one.',
    referralSkip: 'Continue without a code',
    offline: 'You’re offline. Try again when you’re connected.',
  },
  profileRow: 'What brings you to Nexa',
  welcomeCard: {
    title: 'Welcome to Nexa',
    subtitle: 'Three things to try. Each one ticks itself off.',
    dismiss: 'Hide the welcome card',
    items: {
      search: {
        title: 'Search for something',
        body: 'A topic, a product or a store.',
        icon: 'search-outline',
      },
      follow_store: {
        title: 'Follow a store',
        body: 'See their new products first.',
        icon: 'storefront-outline',
      },
      open_product: {
        title: 'Open a trending product',
        body: 'See what people are buying now.',
        icon: 'flame-outline',
      },
    } satisfies Record<WelcomeItemId, { title: string; body: string; icon: Icon }>,
    done: 'Done',
  },
  intentWords: { buy: 'Buying', sell: 'Selling', both: 'Buying and selling' } satisfies Record<
    OnboardingIntent,
    string
  >,
} as const;
