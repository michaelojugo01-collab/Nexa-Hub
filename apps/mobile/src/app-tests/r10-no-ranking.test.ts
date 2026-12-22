import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * R10 hard rule: scoring, ranking, diversity (2 per seller), featured positions, exclusions
 * and leaderboard ranks are the server's. The feed, leaderboard and collection code only
 * draws what it is sent, in the order it is sent. This scans that source for sorting,
 * scoring, per-seller counting and filtering by anything but "can this app draw it".
 */
const root = join(__dirname, '..');
const dirs = ['features/feed', 'features/discovery-leaderboards', 'features/collections'].map((d) =>
  join(root, d),
);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const sources = dirs.flatMap(files);

const forbidden: { name: string; pattern: RegExp }[] = [
  { name: 'sorting', pattern: /\.sort\(|\.toSorted\(|localeCompare/ },
  { name: 'scores or weights', pattern: /\bscore\b|\bweights?\b|velocity|recency/i },
  { name: 'adding things up', pattern: /\.reduce\(/ },
  { name: 'counting per seller', pattern: /perSeller|sellerCount|MAX_PER_SELLER|maxPerSeller/ },
  { name: 'shuffling or random order', pattern: /Math\.random/ },
  {
    name: 'filtering by price, stock or seller',
    pattern: /\.filter\([^)]*(amountKobo|stock|storeSlug|store\.slug|sold)/,
  },
  { name: 'placing featured items', pattern: /\bsplice\(|FEATURED_POSITIONS|\[3,\s*12,\s*24\]/ },
];

describe('the app does no feed scoring, ranking or diversity (R10)', () => {
  it('scans the feed, leaderboard and collection source', () => {
    expect(sources.some((f) => f.endsWith('FeedCard.tsx'))).toBe(true);
    expect(sources.some((f) => f.endsWith('LeaderboardsScreen.tsx'))).toBe(true);
    expect(sources.some((f) => f.endsWith('CollectionScreen.tsx'))).toBe(true);
  });

  it.each(forbidden)('has no $name', ({ pattern }) => {
    const hits = sources.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line: line.trim(), at: `${relative(root, file)}:${i + 1}` }))
        .filter(
          ({ line }) =>
            !line.startsWith('//') &&
            !line.startsWith('*') &&
            !line.startsWith('/*') &&
            pattern.test(line),
        ),
    );
    expect(hits).toEqual([]);
  });

  it('never sends text people typed, phone numbers or emails with feed events', () => {
    const text = sources.map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(text).not.toMatch(/\.phone\b|\.email\b|phoneNumber|emailAddress/);
    const analytics = readFileSync(join(root, 'lib/analytics.ts'), 'utf8');
    const block = analytics.slice(analytics.indexOf('export type FeedEventProps'));
    expect(block.slice(0, block.indexOf('};'))).not.toMatch(/name|title|text|query|phone|email/i);
  });
});
