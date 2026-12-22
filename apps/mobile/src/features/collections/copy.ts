/** R10 featured collections (draft copy for the owner; titles, notes and dates are the server's). */
export const collectionCopy = {
  railTitle: 'Featured collections',
  items: (n: number) => `${n} item${n === 1 ? '' : 's'}`,
  curatedBy: (who: string) => `Picked by ${who}`,
  share: 'Share collection',
  shareMessage: (title: string, url: string) => `${title} on Nexa Hub: ${url}`,
  endedTitle: 'This collection has ended',
  notFoundTitle: 'Collection not found',
  backToDiscover: 'Back to Discover',
  empty: 'Nothing in this collection right now.',
};
