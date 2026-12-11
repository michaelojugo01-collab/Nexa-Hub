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
  share: {
    title: 'Share it',
    tipsTitle: 'Where sharing works best',
    done: 'Done',
  },
} as const;
