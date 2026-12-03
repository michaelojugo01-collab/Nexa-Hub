import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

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

it('names the accent font only in AccentText (and the web font loader)', () => {
  const offenders = sources.filter(
    (f) =>
      /BlackOpsOne|fontFamily\.accent/.test(readFileSync(f, 'utf8')) &&
      !/components\/AccentText\.tsx$|theme\/use-web-fonts\.web\.ts$/.test(f),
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
