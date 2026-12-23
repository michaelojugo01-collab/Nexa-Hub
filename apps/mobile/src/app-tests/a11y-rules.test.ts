import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

// Accessibility rules checked on the source (Phase 4). Screen readers need a role and a name
// on everything you can press; icon-only buttons need a 48-point touch area.
const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return ['__tests__', 'app-tests', 'test', 'dev'].includes(name) ? [] : files(path);
    }
    return name.endsWith('.tsx') ? [path] : [];
  });
}

// The OTP row is a pass-through to the hidden input, which carries the label.
const ALLOWED = new Set(['features/auth/OtpInput.tsx']);

type Pressable = { where: string; tag: string; body: string };

function pressables(): Pressable[] {
  const out: Pressable[] = [];
  for (const file of files(SRC)) {
    const rel = relative(SRC, file);
    if (ALLOWED.has(rel)) continue;
    const s = readFileSync(file, 'utf8');
    for (const m of s.matchAll(/<(Pressable|AnimatedPressable)\b/g)) {
      let i = m.index + m[0].length;
      let depth = 0;
      for (; i < s.length; i++) {
        const c = s[i];
        if (c === '{') depth++;
        else if (c === '}') depth--;
        else if (c === '>' && depth === 0 && s[i - 1] !== '=') break;
      }
      const tag = s.slice(m.index, i + 1);
      const end = tag.endsWith('/>') ? i : s.indexOf(`</${m[1]}>`, i);
      const line = s.slice(0, m.index).split('\n').length;
      out.push({ where: `${rel}:${line}`, tag, body: s.slice(i + 1, end) });
    }
  }
  return out;
}

const all = pressables();

it('finds the pressables (scan sanity)', () => {
  expect(all.length).toBeGreaterThan(100);
});

it('gives everything pressable a role', () => {
  const offenders = all
    .filter((p) => !p.tag.includes('accessibilityRole') && !p.tag.includes('{...'))
    .map((p) => p.where);
  expect(offenders).toEqual([]);
});

it('gives everything pressable a name (a label or visible text)', () => {
  const offenders = all
    .filter(
      (p) =>
        !p.tag.includes('accessibilityLabel') &&
        !p.tag.includes('{...') &&
        !/<(Text|AccentText)\b/.test(p.body),
    )
    .map((p) => p.where);
  expect(offenders).toEqual([]);
});

it('gives icon-only buttons a 48-point touch area', () => {
  const offenders = all
    // Wrappers (content and props passed in by the caller) are checked where they are used.
    .filter(
      (p) =>
        !p.tag.includes('{...') &&
        !/<(Text|View|Image|Avatar|SelectionMark)\b|\{children\}/.test(p.body),
    )
    // Full-screen backdrops are big enough.
    .filter((p) => !/hitSlop|\b(min-)?h-(12|14|16)\b|\bp-[34]\b|\binset-0\b/.test(p.tag))
    .map((p) => p.where);
  expect(offenders).toEqual([]);
});

it('draws no pressable shorter than 40 points (A-01; hitSlop makes up the 48)', () => {
  const offenders = all
    .filter((p) => /className="[^"]*\b(min-)?h-[4-9]\b|'(min-)?h-[4-9] /.test(p.tag))
    .filter((p) => !/\bw-[4-9]\b/.test(p.tag))
    .map((p) => p.where);
  expect(offenders).toEqual([]);
});
