import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * F11 hard rule: every number, percentage, change, rate and chart point comes from the
 * server; the analytics code only formats and draws. This scans the analytics source (not
 * tests, not the mock server) for sums, averages, divisions and percentage maths.
 */
const root = join(__dirname, '..');
const dirs = ['features/analytics', 'features/attribution', 'lib/events'].map((d) => join(root, d));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const sources = dirs.flatMap(files);

const forbidden: { name: string; pattern: RegExp }[] = [
  { name: 'adding things up (reduce)', pattern: /\.reduce\(/ },
  { name: 'division', pattern: /[\w)\]]\s\/\s[\w(]/ },
  { name: 'percentage maths', pattern: /\*\s*100\b|\/\s*100\b/ },
  { name: 'rounding a figure', pattern: /\bMath\.(round|ceil)\(|\.toFixed\(/ },
  { name: 'averages or totals', pattern: /\b(average|avg|mean|total)\s*[+=]/i },
  {
    name: 'a change worked out on the phone',
    pattern: /previousValue\s*[-+*/]|[-+*/]\s*\w*\.previousValue/,
  },
];

describe('no analytics maths in the app (F11)', () => {
  it('scans the analytics source', () => {
    expect(sources.some((f) => f.endsWith('AnalyticsScreen.tsx'))).toBe(true);
    expect(sources.some((f) => f.endsWith('MetricWidget.tsx'))).toBe(true);
    expect(sources.length).toBeGreaterThan(15);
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

  it('never shows phone numbers or email addresses in analytics', () => {
    const text = sources.map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(text).not.toMatch(/\.phone\b|\.email\b|phoneNumber|emailAddress/);
  });
});
