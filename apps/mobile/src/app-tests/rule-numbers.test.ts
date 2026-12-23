import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * M-03: rules that belong to the server (prices, days, hours) are never typed into the app's
 * text. They come as rule lines with GET /v1/explainers (`useRule`, `RuleNote`).
 */
const FEATURES = join(__dirname, '../features');

/** Not the server's rules: times someone picks, the app's own lock, and marketing words. */
const ALLOWED = [
  /'\d+ hours? ago'/, // how long ago a post went up (choices)
  /label: '\d+ days'/, // the periods to look at in analytics
  /after 5 minutes away/, // the app lock, on this phone
  /in (about )?5 minutes/, // "Your store and first product in 5 minutes"
  /From 1 to 365 days|Choose 1 to 365 days/, // the form's own limits, checked as you type
];

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === '__tests__' || n === 'dev' ? [] : files(p);
    return /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });

it('no price, day or hour rule is typed into the app', () => {
  const found = files(FEATURES).flatMap((f) =>
    readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|\s\/\/ .*$/gm, '')
      .split('\n')
      .filter((l) => /₦\d|\b\d+ ?(hours?|days?|minutes)\b/i.test(l))
      .filter((l) => !ALLOWED.some((a) => a.test(l)))
      .map((l) => `${f.split('features/')[1]}: ${l.trim()}`),
  );
  expect(found).toEqual([]);
});
