/** Guidance text the app owns (labels only; teaching text comes from the server). */
export const guidanceCopy = {
  info: (title: string) => `What is ${title.toLowerCase()}?`,
  infoFallback: 'More about this',
  close: 'Close',
  gotIt: 'Got it',
  loading: 'Loading…',
  unavailable: 'We couldn’t load this right now. Try again in a moment.',
  dismissTip: 'Dismiss tip',
  newDot: 'New',
} as const;
