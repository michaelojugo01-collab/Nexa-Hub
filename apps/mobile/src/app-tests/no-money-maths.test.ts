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

const sources = files(root);

describe('no money maths in the app', () => {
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

describe('earnings wording (Part 9 decision #1 is open)', () => {
  it('never says or suggests Nexa holds the seller’s money in a wallet', () => {
    const text = readFileSync(join(root, 'features/earnings/copy.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(text).not.toMatch(
      /wallet|we hold|held by nexa|your balance with us|we keep your money/i,
    );
  });

  it('keeps every earnings screen’s words in copy.ts (no other quoted UI text there)', () => {
    const screens = sources.filter(
      (f) => /features[/\\]earnings[/\\]/.test(f) && f.endsWith('.tsx'),
    );
    expect(screens.length).toBeGreaterThan(5);
    for (const file of screens) {
      // JSX text children like >Some words< must not appear: everything comes from `copy`.
      const jsxText = readFileSync(file, 'utf8').match(/>\s*[A-Z][a-z]+[^<{}]*</g) ?? [];
      expect({ file: relative(root, file), jsxText }).toEqual({
        file: relative(root, file),
        jsxText: [],
      });
    }
  });
});

describe('refunds and disputes (F8): the server decides', () => {
  const refundFiles = sources.filter(
    (f) => /features[/\\]disputes[/\\]/.test(f) || f.endsWith('OrderDetailScreen.tsx'),
  );
  const code = (file: string) =>
    readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

  it('scans the refund screens', () => {
    expect(refundFiles.length).toBeGreaterThan(8);
  });

  it('never works out eligibility or a refund amount in the app', () => {
    const rules = [
      /REFUND_WINDOW_DAYS|SUBSTANTIAL_USE|ABUSE_LIMIT/, // the server's rule constants
      /\b7\s*\*\s*(24|86_?400|DAY)/, // a 7-day window
      /\b48\s*\*/, // a 48-hour deadline
      /pageCount|positionSec|durationSec|downloadsUsed/, // usage numbers to judge
      /\b(sellerNet|priceKobo|feeKobo)\b/, // amounts to work a refund out from
      /(paidAt|orderedAt|respondBy)\)?\s*[-+<>]\s*\w/, // date maths on the order
    ];
    for (const file of refundFiles) {
      const text = code(file);
      for (const rule of rules) {
        expect({ file: relative(root, file), rule: String(rule), hit: rule.test(text) }).toEqual({
          file: relative(root, file),
          rule: String(rule),
          hit: false,
        });
      }
    }
  });

  it('never shows or hints at the refund abuse limit', () => {
    const text = refundFiles.map(code).join('\n');
    expect(text).not.toMatch(/\babuse|\bthreshold|refund rate|too many refunds|refunds left/i);
  });

  it('has no chat: no messaging words, routes or endpoints, only timeline notes', () => {
    // The dispute screens only (the order screen links to the separate seller chat).
    const text = refundFiles
      .filter((f) => /features[/\\]disputes[/\\]/.test(f))
      .map(code)
      .join('\n');
    expect(text).not.toMatch(
      /\bchat\b|conversation|direct message|\bDMs?\b|\breply\b|typing…|\/messages/i,
    );
    const client = readFileSync(join(root, '../../../packages/api-contract/src/client.ts'), 'utf8');
    expect(client).not.toMatch(/disputes\/[^'`]*\/(messages|chat|replies)/);
    expect(readdirSync(join(root, 'app/disputes')).sort()).toEqual([
      '[id].tsx',
      '_layout.tsx',
      'index.tsx',
    ]);
  });
});

describe('notifications (F9): the server decides', () => {
  const files = sources.filter((f) => /features[/\\]notifications[/\\]/.test(f));
  const code = (file: string) =>
    readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

  it('scans the notification screens', () => {
    expect(files.length).toBeGreaterThan(6);
  });

  it('never decides who is told or on which channel (no catalogue, no channel rules)', () => {
    // Dev settings (mock-only tools, e.g. "Send every event to me") are left out.
    for (const file of sources.filter((f) => !/features[/\\]dev[/\\]/.test(f))) {
      expect({
        file: relative(root, file),
        hit: /NOTIFICATION_CATALOGUE/.test(code(file)),
      }).toEqual({
        file: relative(root, file),
        hit: false,
      });
    }
  });
});

describe('chat: the server decides what is risky, and never shows contact details', () => {
  const files = sources.filter((f) => /features[/\\]chat[/\\]/.test(f));
  const code = (file: string) =>
    readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

  it('scans the chat screens', () => {
    expect(files.length).toBeGreaterThan(8);
  });

  it('has no flagging rules of its own (account numbers, WhatsApp, links)', () => {
    const text = files.map(code).join('\n');
    expect(text).not.toMatch(/\\d\{10\}|whatsapp|wa\\\.me|opay|palmpay|flagOf/i);
  });

  it('never reads or shows a phone number or email in chat', () => {
    const text = files.map(code).join('\n');
    expect(text).not.toMatch(/\.phone\b|\.email\b|formatNigerianPhone/);
  });
});
