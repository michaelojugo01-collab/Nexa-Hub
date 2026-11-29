import { useRecentSearches, RECENT_SEARCHES_MAX } from '../recent-searches';

describe('recent searches (on the phone only)', () => {
  beforeEach(() => useRecentSearches.getState().clear());

  it('keeps the last 10, newest first, without duplicates', () => {
    const { add } = useRecentSearches.getState();
    for (let i = 1; i <= 12; i++) add(`query ${i}`);
    add('Query 5');
    const items = useRecentSearches.getState().items;
    expect(items).toHaveLength(RECENT_SEARCHES_MAX);
    expect(items[0]).toBe('Query 5');
    expect(items.filter((i) => i.toLowerCase() === 'query 5')).toHaveLength(1);
    expect(items).not.toContain('query 1');
  });

  it('saves to a file and clears it', () => {
    const fs = (jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> }).__fs;
    useRecentSearches.getState().add('aso ebi');
    expect([...fs.keys()].some((k) => k.endsWith('nexa-recent-searches-v1.json'))).toBe(true);
    useRecentSearches.getState().clear();
    expect(useRecentSearches.getState().items).toEqual([]);
    expect([...fs.keys()].some((k) => k.endsWith('nexa-recent-searches-v1.json'))).toBe(false);
  });

  it('ignores one-letter searches', () => {
    useRecentSearches.getState().add(' a ');
    expect(useRecentSearches.getState().items).toEqual([]);
  });
});
