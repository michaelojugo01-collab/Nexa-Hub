import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

import { spacing } from '@nexa/ui';

// Black Ops One only through AccentText, and AccentText only in approved places.
const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
    return /\.(tsx?)$/.test(name) ? [path] : [];
  });
}

const sources = files(SRC).filter((f) => !f.includes('app-tests'));

it('names the accent font only in AccentText (and the font loaders)', () => {
  const offenders = sources.filter(
    (f) =>
      /BlackOpsOne|fontFamily\.accent/.test(readFileSync(f, 'utf8')) &&
      !/components\/AccentText\.tsx$|theme\/use-app-fonts(\.web)?\.ts$/.test(f),
  );
  expect(offenders).toEqual([]);
});

it('sets no font weights', () => {
  // Text.tsx names fontWeight only to remove it from the style type.
  const offenders = sources.filter(
    (f) =>
      !f.endsWith('components/Text.tsx') &&
      /fontWeight|\bfont-(thin|light|normal|medium|semibold|bold|extrabold|black)\b/.test(
        readFileSync(f, 'utf8'),
      ),
  );
  expect(offenders).toEqual([]);
});

// Tailwind drops a size class that has no token (w-56, h-28) without a word, so the element
// silently loses its size. KNOWN lists the ones found on 2026-12-22 and not fixed yet: only
// ever remove lines from it.
const KNOWN = new Set([
  'components/Skeleton.tsx h-3.5',
  'features/account/DataExportScreen.tsx h-28',
  'features/analytics/MetricDetailScreen.tsx h-9',
  'features/analytics/MetricWidget.tsx h-7',
  'features/analytics/MetricWidget.tsx w-28',
  'features/checkout/OrderDetailScreen.tsx h-64',
  'features/disputes/ReportProblemScreen.tsx h-48',
  'features/disputes/Timeline.tsx h-7',
  'features/disputes/Timeline.tsx w-7',
  'features/earnings/EarningsScreen.tsx h-28',
  'features/guidance/HelpScreen.tsx h-64',
  'features/imports/ImportCheckScreen.tsx h-28',
  'features/imports/ImportInviteScreen.tsx h-64',
  'features/imports/ImportStatusScreen.tsx h-28',
  'features/launch/ProductIdeasSheet.tsx max-h-96',
  'features/library/OpenItemScreen.tsx h-64',
  'features/memberships/MembersScreen.tsx h-28',
  'features/memberships/PostsScreen.tsx h-28',
  'features/notifications/InboxScreen.tsx h-9',
  'features/notifications/InboxScreen.tsx w-9',
  'features/onboarding/InterestsScreen.tsx w-28',
  'features/physical-checkout/AddressFormScreen.tsx max-h-96',
  'features/physical-sales/SaleScreen.tsx h-28',
  'features/physical/DeliveryFields.tsx max-h-80',
  'features/profile/BecomeSellerSheet.tsx max-h-96',
  'features/search/SearchScreen.tsx h-11',
  'features/stores/PublicStoreScreen.tsx h-28',
  'features/tips/TopSupportersCard.tsx h-28',
]);

it('uses only size classes that exist as tokens', () => {
  const found = new Set<string>();
  for (const f of sources.filter((s) => s.endsWith('.tsx'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(
      /(?<![\w-])(?:(?:min-|max-)?[wh]|gap(?:-[xy])?|[pm][xytblr]?)-(\d+(?:\.\d+)?)(?![\w/.-])/g,
    )) {
      if (!(m[1]! in spacing)) found.add(`${relative(SRC, f)} ${m[0]}`);
    }
  }
  expect([...found].filter((x) => !KNOWN.has(x))).toEqual([]);
  // A fixed one leaves the list, so it can't come back.
  expect([...KNOWN].filter((x) => !found.has(x))).toEqual([]);
});

describe('design lint rules (packages/config/eslint-design.js)', () => {
  // The rules are AST selectors; run them through ESLint on small samples so a broken
  // selector (one that silently matches nothing) fails here.
  const { Linter } = require('eslint') as typeof import('eslint');
  const { designRules } = require('@nexa/config/eslint-design') as {
    designRules: import('eslint').Linter.RulesRecord;
  };
  const linter = new Linter({ configType: 'flat' });
  const lint = (code: string) =>
    linter.verify(code, [
      {
        languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
        rules: designRules,
      },
    ]);

  it.each([
    ['a raw hex colour', `const c = { color: '#1A1A1A' };`],
    ['a raw rgba colour', `const c = { backgroundColor: 'rgba(0,0,0,0.5)' };`],
    ['an arbitrary class', `const x = <Text className="text-[10px] text-text" />;`],
    ['an arbitrary class in a template', 'const x = `mt-1 max-w-[80%] ${y}`;'],
    ['a raw size', `const s = { width: 120, paddingBottom: 24 };`],
    ['a font weight', `const s = { fontWeight: '600' };`],
    ['a weight class', `const x = <Text className="font-bold" />;`],
  ])('flags %s', (_name, code) => {
    expect(lint(code).length).toBeGreaterThan(0);
  });

  it.each([
    ['token classes', `const x = <View className="max-w-4/5 aspect-4/3 p-4 text-caption" />;`],
    ['theme colours', `const s = { color: colors.text, borderWidth: 1, flex: 1 };`],
    ['spacing tokens', `const s = { paddingBottom: spacing[6], width: '100%', top: 0 };`],
  ])('allows %s', (_name, code) => {
    expect(lint(code)).toEqual([]);
  });
});

it('uses only corner sizes that exist in the radius tokens', () => {
  // The preset replaces Tailwind's radius scale, so a class like rounded-2xl silently does
  // nothing (square corners). Every rounded-* class must name a token.
  const { radius } = require('@nexa/ui') as { radius: Record<string, number> };
  const sizes = Object.keys(radius);
  const offenders: string[] = [];
  for (const f of sources) {
    const text = readFileSync(f, 'utf8');
    for (const [, cls] of text.matchAll(/\brounded-((?:[tblr]{1,2}-)?[a-z0-9]+)\b/g)) {
      const size = cls!.replace(/^[tblr]{1,2}-/, '');
      if (!sizes.includes(size)) offenders.push(`${f.replace(SRC, '')}: rounded-${cls}`);
    }
  }
  expect(offenders).toEqual([]);
});
