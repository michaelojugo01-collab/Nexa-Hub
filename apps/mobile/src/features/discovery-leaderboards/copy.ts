/** R10 leaderboards (draft copy for the owner; ranks, changes, badges and messages are the server's). */
export const leaderboardCopy = {
  // Not "Leaderboards": R12's earner boards have that name, and both can be on.
  title: 'Top and trending',
  tabs: [
    { value: 'creators', label: 'Top creators' },
    { value: 'products', label: 'Trending products' },
  ] as const,
  periods: [
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
  ] as const,
  allCategories: 'All',
  categoryLabel: 'Category',
  yourRank: 'Your rank',
  optOutLabel: 'Show my store on leaderboards',
  optOutHint: 'Turn this off to leave every leaderboard. You can come back any time.',
  rank: (n: number) => `Number ${n}`,
  emptyTitle: 'No one here yet',
  emptyBody: 'Leaderboards fill up as sellers make sales this period.',
  updated: (label: string) => `${label}. Updated hourly.`,
  howRanked: 'Ranked by sales this period. Earnings are never shown.',
};
