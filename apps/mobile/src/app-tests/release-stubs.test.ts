import fs from 'fs';
import path from 'path';

/**
 * Audit S-08: a release build swaps the mocks, Dev settings and the pretend checkout for stand-ins
 * (release-stubs.js). Everything the app imports from them must exist in the stand-in, or the
 * release app would break where no test runs. The bundle itself: check-release-bundle.mjs.
 */
const { releaseStub } = require('../../release-stubs') as {
  releaseStub: (name: string, on: { dev: boolean; useMocks: boolean }) => string | null;
};
const src = path.join(__dirname, '..');
const RELEASE = { dev: false, useMocks: false };

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const full = path.join(dir, f.name);
    if (f.isDirectory()) return /test/.test(f.name) ? [] : files(full);
    return /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [full] : [];
  });

/** Named value imports (not types) of a module that gets swapped. */
function swappedImports(file: string) {
  const text = fs.readFileSync(file, 'utf8');
  return [...text.matchAll(/import (type )?\{([^}]*)\} from '([^']+)'/g)].flatMap((m) => {
    const stub = m[1] ? null : releaseStub(m[3]!, RELEASE);
    if (!stub) return [];
    return m[2]!
      .split(',')
      .map((n) => n.trim())
      .filter((n) => n && !n.startsWith('type '))
      .map((name) => ({ file: path.relative(src, file), name, stub }));
  });
}

describe('stand-ins in a release build', () => {
  it('are used only without mocks and outside development', () => {
    expect(releaseStub('@nexa/mocks', RELEASE)).toMatch(/release.mocks\.ts$/);
    expect(releaseStub('@nexa/mocks', { dev: true, useMocks: false })).toBeNull();
    expect(releaseStub('@nexa/mocks', { dev: false, useMocks: true })).toBeNull();
    expect(releaseStub('@/features/checkout/BuySheet', RELEASE)).toBeNull();
  });

  it('have everything the app imports from what they replace', () => {
    // Code that is swapped out itself doesn't count.
    const kept = files(src).filter(
      (f) => !/features[\\/]dev[\\/]|MockCheckoutScreen|mocks[\\/]content-files/.test(f),
    );
    const used = kept.flatMap(swappedImports);
    expect(used.map((u) => u.name)).toEqual(
      expect.arrayContaining(['createMockBackend', 'DevSettingsScreen', 'MockCheckoutScreen']),
    );
    const missing = used.filter(
      (u) => !new RegExp(`\\b${u.name}\\b`).test(fs.readFileSync(u.stub, 'utf8')),
    );
    expect(missing).toEqual([]);
  });
});
