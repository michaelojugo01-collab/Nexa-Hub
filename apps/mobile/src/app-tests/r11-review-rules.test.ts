import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * R11 hard rules, scanned in the source: the app never works out an average, a count or a
 * share, and never asks for a good rating or offers anything for a review.
 */
const dir = join(__dirname, '../features/reviews');
const sources = readdirSync(dir)
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => ({
    file: f,
    code: readFileSync(join(dir, f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, ''),
  }));

const maths: [string, RegExp][] = [
  ['adding things up', /\.reduce\(/],
  ['rounding', /\bMath\.(round|ceil|floor)\(|\.toFixed\(/],
  ['division', /[\w)\]]\s\/\s[\w(]/],
  ['arithmetic on an average, count or share', /\.(average|count|share|rating)\s*[-+*/]\s*[\w(]/],
  ['sorting reviews on the phone', /\.sort\(/],
];

describe('review rules in the app (R11)', () => {
  it('scans the review source', () => expect(sources.length).toBeGreaterThan(10));

  it.each(maths)('has no %s', (_, pattern) => {
    expect(sources.filter((s) => pattern.test(s.code)).map((s) => s.file)).toEqual([]);
  });

  it('never asks for a rating or offers anything for a review', () => {
    const banned =
      /leave (us )?(5|five)|(5|five)[- ]star(s)? (review|rating)|give (us|them) (5|five)|reward|discount|coupon|bonus|earn points|\bgifts?\b|positive review|good review/i;
    expect(sources.filter((s) => banned.test(s.code)).map((s) => s.file)).toEqual([]);
  });
});
