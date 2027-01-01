import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * R15 hard rules: prices, discounts, fees, totals, places left and what may be refunded are the
 * server's; the link to an online event is only its organiser's to type, never shown to guests.
 */
const root = join(__dirname, '..', 'features', 'events');
const files = readdirSync(root).filter((f) => /\.tsx?$/.test(f));
const code = (f: string) =>
  readFileSync(join(root, f), 'utf8')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
const hits = (pattern: RegExp) =>
  files.flatMap((f) =>
    code(f)
      .filter((l) => pattern.test(l))
      .map((l) => `${f}: ${l.trim()}`),
  );

const rules: [string, RegExp][] = [
  ['maths on an amount', /amountKobo\s*[-+*/<>]|[-+*/<>]\s*[\w.!?]*amountKobo\b/],
  ['adding things up', /\.reduce\(/],
  ['maths on places', /\b(placesLeft|sold|available|maxQuantity)\s+[-+*/]\s+[\w(]/],
  ['percent maths', /\w*[pP]ercent\s*[-+*/<>]\s*[\w(]|\*\s*100\b|\/\s*100\b/],
  ['rounding of money', /\.toFixed\(|Math\.round\(/],
  ['its own ranking', /\.(sort|toSorted)\(\s*\(/],
];

describe('no event maths in the app (R15)', () => {
  it('scans the event source', () =>
    expect(files).toEqual(
      expect.arrayContaining(['ChooseTicketsScreen.tsx', 'EventEditorScreen.tsx']),
    ));
  it.each(rules)('has no %s', (_, pattern) => expect(hits(pattern)).toEqual([]));

  it('only the organiser’s forms and the one Join call know the link', () =>
    expect([...new Set(hits(/joinUrl/).map((h) => h.split(':')[0]))].sort()).toEqual([
      'ChangeEventScreens.tsx',
      'EventEditorScreen.tsx',
      'event-draft.ts',
      'join-event.ts',
    ]));
  it('never logs a ticket code or token', () => expect(hits(/console\.|logger\./)).toEqual([]));
});
