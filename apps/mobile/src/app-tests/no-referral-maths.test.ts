import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * R8 hard rule: commission, bonuses, totals, progress, ranks and who can earn are the server's.
 * The app only shows them. Scans the referral code for the rules, sums, sorting and maths.
 */
const dir = join(__dirname, '..', 'features/referrals');
const sources = readdirSync(dir)
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => ({ name: f, text: readFileSync(join(dir, f), 'utf8') }));

const forbidden: { name: string; pattern: RegExp }[] = [
  { name: 'adding things up', pattern: /\.reduce\(/ },
  {
    name: 'ranking or re-ordering',
    pattern: /\.sort\(|\.toSorted\(|\brank\s*[-+*/<>]|[-+*/<>]\s*\w*\.rank\b/,
  },
  { name: 'the commission share', pattern: /\*\s*0?\.25\b|\*\s*25\b|COMMISSION/ },
  { name: 'ambassador pay rules', pattern: /15_?000|1_?500_?000|50_?000\b|\b500\b|BONUS|BASE_PAY/ },
  { name: 'percentage maths', pattern: /[*/]\s*100\b/ },
  {
    name: 'arithmetic on a server figure',
    pattern:
      /\b(amountKobo|verifiedSignups|signups|progressPercent|referredSellers|salesCount)\s+[-+*/]\s+[\w(]/,
  },
  {
    name: 'a server count compared with the minimum',
    pattern: /verifiedSignups\s*[<>]|[<>]=?\s*\w*\.?minimumVerified/,
  },
  { name: 'using the mock server’s rules', pattern: /@nexa\/mocks/ },
  { name: 'phone numbers or emails', pattern: /\.phone\b|\.email\b/ },
];

describe('no referral maths in the app (R8)', () => {
  it('scans the referral source', () => {
    expect(sources.map((s) => s.name)).toEqual(
      expect.arrayContaining(['ReferScreen.tsx', 'AmbassadorScreen.tsx', 'LeaderboardScreen.tsx']),
    );
  });

  it.each(forbidden)('has no $name', ({ pattern }) => {
    const hits = sources.flatMap((s) =>
      s.text
        .split('\n')
        .map((line, i) => ({ line: line.trim(), at: `${s.name}:${i + 1}` }))
        .filter(({ line }) => !/^(\/\/|\*|\/\*)/.test(line) && pattern.test(line)),
    );
    expect(hits).toEqual([]);
  });
});
