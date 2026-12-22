import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * R12 hard rule: volumes, levels, progress, ranks and caps are the server's. The Earner code
 * only formats and draws. (EarnerCardArt.tsx measures its own picture, so there only maths on
 * amounts is forbidden.)
 */
const root = join(__dirname, '..', 'features');
const files = [
  ...['earner', 'leaderboards', 'challenges'].flatMap((dir) =>
    readdirSync(join(root, dir)).map((f) => join(dir, f)),
  ),
  join('earnings', 'AirdropCard.tsx'),
].filter((f) => /\.tsx?$/.test(f));
const code = (f: string) =>
  readFileSync(join(root, f), 'utf8')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));

const everywhere: [string, RegExp][] = [
  ['maths on an amount', /amountKobo\s*[-+*/<>]|[-+*/<>]\s*[\w.!?]*amountKobo\b/],
  ['adding things up', /\.reduce\(/],
  ['the thresholds', /EARNER_LEVELS|threshold(Kobo|\.amountKobo)|5_?000_?000/],
  ['progress maths', /progressPercent\s*[-+*/<>]|[-+*/<>]\s*[\w.]*progressPercent/],
  ['rank comparisons', /\.(rank|place)\s*[-+<>]/],
  ['challenge progress maths', /\.percent\s*[-+*/<>]|[-+*/<>]\s*[\w.]*\.percent\b/],
  ['its own ranking', /\.(sort|toSorted)\(\s*\(/],
  ['the airdrop caps', /perAirdrop|perSellerMonthly|monthlyCap/],
];
const notInTheDrawing: [string, RegExp][] = [
  ['percentages', /\*\s*100\b|\/\s*100\b/],
  ['rounding', /Math\.(round|ceil|floor)\(|\.toFixed\(/],
];

describe('no Earner maths in the app (R12)', () => {
  it('scans the Earner source', () =>
    expect(files).toEqual(
      expect.arrayContaining([
        join('earner', 'EarnerScreen.tsx'),
        join('challenges', 'challenge-ui.tsx'),
      ]),
    ));

  it.each([...everywhere, ...notInTheDrawing])('has no %s', (name, pattern) => {
    const skipArt = notInTheDrawing.some(([n]) => n === name);
    const hits = files
      .filter((f) => !(skipArt && f === join('earner', 'EarnerCardArt.tsx')))
      .flatMap((f) =>
        code(f)
          .filter((l) => pattern.test(l))
          .map((l) => `${f}: ${l.trim()}`),
      );
    expect(hits).toEqual([]);
  });
});
