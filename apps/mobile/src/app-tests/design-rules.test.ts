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

it('uses the shared Toggle, so every switch gets readable colours', () => {
  const offenders = sources
    .filter((f) =>
      /import \{[^}]*\bSwitch\b[^}]*\} from 'react-native'/.test(readFileSync(f, 'utf8')),
    )
    .map((f) => relative(SRC, f));
  expect(offenders).toEqual(['components/Toggle.tsx']);
});

// Tailwind drops a size class that has no token (w-56, h-28) without a word, so the element
// silently loses its size. Use a step from the scale, or add a named token (w-rail).
it('uses only size classes that exist as tokens', () => {
  const found = new Set<string>();
  for (const f of sources.filter((s) => s.endsWith('.tsx'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(
      /(?<![\w-])(?:(?:min-|max-)?[wh]|gap(?:-[xy])?|[pm][xytblr]?)-(\d+(?:\.\d+)?)(?![\w/.-])/g,
    )) {
      if (!(m[1]! in spacing)) found.add(`${relative(SRC, f)} ${m[0]}`);
    }
  }
  expect([...found]).toEqual([]);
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

it('search rows keep the 20-point edge of the product cards under them', () => {
  // They sat 8 points outside it: the tabs, the results line, the chips and the correction.
  const search = sources.filter((f) => /features\/search\/(Search|Results|Correction)/.test(f));
  expect(search.length).toBeGreaterThan(2);
  const offenders = search.flatMap((f) =>
    [
      ...readFileSync(f, 'utf8').matchAll(/(?:className|contentContainerClassName)="([^"]*)"/g),
    ].flatMap(([, cls]) =>
      // Pills and boxes have their own inner padding; full-width rows don't have a corner.
      /\b[mp]x-3\b/.test(cls!) && (/\bmx-3\b/.test(cls!) || !/\brounded-/.test(cls!))
        ? [`${relative(SRC, f)}: ${cls}`]
        : [],
    ),
  );
  expect(offenders).toEqual([]);
});

describe('one header per screen', () => {
  // seller/_layout.tsx shows the native header unless a route says otherwise, so a screen with its
  // own ScreenHeader has to be listed there, or it gets two.
  it('lists every seller screen that draws its own header', () => {
    const routes = join(SRC, 'app/seller');
    const layout = readFileSync(join(routes, '_layout.tsx'), 'utf8');
    const twice = files(routes)
      .filter((f) => !f.endsWith('_layout.tsx'))
      .filter((f) => !layout.includes(`name="${relative(routes, f).slice(0, -4)}"`))
      .filter((f) => {
        const from = readFileSync(f, 'utf8').matchAll(/from '@\/(features\/[^']+)'/g);
        return [...from].some(([, file]) =>
          sources.some(
            (x) => x === join(SRC, `${file}.tsx`) && /<ScreenHeader/.test(readFileSync(x, 'utf8')),
          ),
        );
      })
      .map((f) => relative(routes, f));
    expect(twice).toEqual([]);
  });
});
