import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Audit F-01: `import { Ionicons } from '@expo/vector-icons'` puts all 19 icon fonts (about 4 MB) in
 * the app. Import the one font: '@expo/vector-icons/Ionicons'.
 */
const src = join(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });

it('icons come from their own font file', () => {
  const whole = files(src).filter((p) =>
    /from '@expo\/vector-icons'/.test(readFileSync(p, 'utf8')),
  );
  expect(whole.filter((p) => !p.endsWith('bundle-size.test.ts'))).toEqual([]);
});

it('no QR code uses an SVG logo (its CSS parser is left out: svg-css-stub.js)', () => {
  const logos = files(src).filter((p) => /logoSVG=/.test(readFileSync(p, 'utf8')));
  expect(logos.filter((p) => !p.endsWith('bundle-size.test.ts'))).toEqual([]);
});
