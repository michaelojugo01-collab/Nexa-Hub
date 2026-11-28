import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The app never calculates prices, fees or totals (CLAUDE.md, spec F6): it shows the amounts
 * the server returns. This scans the app's source (not tests, not the shared mock server) for
 * arithmetic on kobo amounts, the fee rule, or the mock's fee function.
 */
const root = join(__dirname, '..');
const skip = /(__tests__|app-tests|[/\\]test[/\\])/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return skip.test(path + '/') ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const forbidden: { name: string; pattern: RegExp }[] = [
  { name: 'arithmetic on a kobo amount', pattern: /\b\w*[Kk]obo\b\s*[-+*/%]\s*[\w(]/ },
  { name: 'arithmetic with a kobo amount', pattern: /[\w)]\s*[-+*/%]\s*[\w.]*\.amountKobo\b/ },
  { name: 'the fee percentage', pattern: /\*\s*5\s*\/\s*100|\*\s*0\.05\b|PLATFORM_FEE/ },
  { name: 'the mock fee function', pattern: /platformFeeKobo/ },
  { name: 'summing amounts', pattern: /reduce\([^)]*amountKobo/ },
];

describe('no money maths in the app', () => {
  const sources = files(root);

  it('scans the app source', () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(sources.some((f) => f.endsWith('BuySheet.tsx'))).toBe(true);
  });

  it.each(forbidden)('has no $name', ({ pattern }) => {
    const hits = sources.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line: line.trim(), at: `${relative(root, file)}:${i + 1}` }))
        .filter(
          ({ line }) => !line.startsWith('//') && !line.startsWith('*') && pattern.test(line),
        ),
    );
    expect(hits).toEqual([]);
  });
});
