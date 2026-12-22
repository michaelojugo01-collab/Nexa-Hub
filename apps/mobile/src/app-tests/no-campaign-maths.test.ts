import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * R14 hard rule: rates, budgets, fees, reach, reserves and views are the server's. The campaign
 * code only formats and draws what it was sent.
 */
const root = join(__dirname, '..', 'features', 'campaigns');
const files = readdirSync(root).filter((f) => /\.tsx?$/.test(f));
const code = (f: string) =>
  readFileSync(join(root, f), 'utf8')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));

const rules: [string, RegExp][] = [
  ['maths on an amount', /amountKobo\s*[-+*/<>]|[-+*/<>]\s*[\w.!?]*amountKobo\b/],
  ['adding things up', /\.reduce\(/],
  ['maths on views', /views(\??\.\w+)?\s*[-+*/<>]\s*\d|\/\s*1_?000\b/i],
  ['percent maths', /\w*[pP]ercent\s*[-+*/<>]\s*[\w(]|\*\s*100\b|\/\s*100\b/],
  ['rounding', /Math\.(round|ceil|floor)\(|\.toFixed\(/],
  ['its own ranking', /\.(sort|toSorted)\(\s*\(/],
  ['reading a platform itself', /\bfetch\(|axios|graph\.instagram|open\.tiktokapis|googleapis/],
];

describe('no campaign maths in the app (R14)', () => {
  it('scans the campaign source', () =>
    expect(files).toEqual(
      expect.arrayContaining(['CampaignEditorScreen.tsx', 'FundCampaignScreen.tsx']),
    ));

  it.each(rules)('has no %s', (_, pattern) => {
    const hits = files.flatMap((f) =>
      code(f)
        .filter((l) => pattern.test(l))
        .map((l) => `${f}: ${l.trim()}`),
    );
    expect(hits).toEqual([]);
  });
});
