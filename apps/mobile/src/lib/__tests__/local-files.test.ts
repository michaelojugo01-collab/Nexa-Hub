import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { DELETED_ON_SIGN_OUT, deleteLocalFiles, KEPT_ON_SIGN_OUT } from '@/lib/auth/local-files';
import { secureStorage } from '@/lib/auth/secure-storage';

/** Audit S-01 and S-04: what a person leaves on the phone goes when they sign out. */
const SRC = join(__dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === '__tests__' || name === 'app-tests' || name === 'test' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

const rules = {
  document: [...DELETED_ON_SIGN_OUT.document, ...KEPT_ON_SIGN_OUT.document],
  cache: [...DELETED_ON_SIGN_OUT.cache, ...KEPT_ON_SIGN_OUT.cache],
};

/** Helpers that take the file name from their caller. */
const TAKES_A_NAME = ['lib/json-file.ts', 'upload/job-store.ts', 'mocks/persistence.ts'];

describe('files on the phone', () => {
  const found: { file: string; place: 'document' | 'cache'; name: string }[] = [];
  const unnamed: string[] = [];
  for (const path of sources(SRC)) {
    const file = path.slice(SRC.length + 1);
    if (file === 'lib/auth/local-files.ts') continue;
    const text = readFileSync(path, 'utf8');
    for (const m of text.matchAll(/jsonFile(?:<[^(]*>)?\(\s*'([^']+)'/g))
      found.push({ file, place: 'document', name: m[1]! });
    for (const m of text.matchAll(/fileName = '([^']+)'/g))
      found.push({ file, place: 'document', name: m[1]! });
    for (const m of text.matchAll(
      /new (?:File|Directory)\(\s*Paths\.(document|cache),\s*(?:'([^']+)'|`((?:[^`$]|\$\{(?:[^{}`]|`[^`]*`|\{[^}]*\})*\})+)`|(\w+))/g,
    )) {
      const name = m[2] ?? m[3]?.replace(/\$\{(?:[^{}`]|`[^`]*`|\{[^}]*\})*\}/g, 'x');
      if (name) found.push({ file, place: m[1] as 'document' | 'cache', name });
      else if (!TAKES_A_NAME.some((f) => file.endsWith(f))) unnamed.push(file);
    }
    const uses = [...text.matchAll(/Paths\.(document|cache)/g)].length;
    const read = found.filter((f) => f.file === file && !text.includes(`jsonFile`)).length;
    if (uses > read && !TAKES_A_NAME.some((f) => file.endsWith(f))) unnamed.push(file);
  }

  it('finds them', () => {
    expect(found.length).toBeGreaterThan(18);
    expect(unnamed).toEqual([]);
  });

  it.each(found)('$place/$name ($file) is deleted on sign-out, or kept on purpose', (f) => {
    expect(rules[f.place].some((rule) => rule.test(f.name))).toBe(true);
  });

  it('deletes what is on the list and nothing else', () => {
    const { __fs } = jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> };
    __fs.clear();
    const gone = [
      'file:///docs/nexa-product-draft-prd_1.json',
      'file:///docs/nexa-uploads-v1.json',
      'file:///docs/uploads/abc-notes.pdf',
      'file:///cache/statements/2026-11.pdf',
      'file:///cache/imports/customers.csv',
      'file:///cache/exports/data.zip',
      'file:///cache/nexa-adaeze-qr.png',
    ];
    const kept = [
      'file:///docs/display-prefs.json',
      'file:///docs/nexa-analytics-id-v1.json',
      'file:///docs/someone-elses.db',
    ];
    for (const uri of [...gone, ...kept]) __fs.set(uri, new Uint8Array(1));
    deleteLocalFiles();
    expect([...__fs.keys()].sort()).toEqual([...kept].sort());
  });
});

describe('secure storage', () => {
  const { __keychain } = jest.requireMock('@/lib/auth/keychain') as {
    __keychain: Map<string, string>;
  };

  it('signing out clears every key except the ones about the phone', async () => {
    const text = readFileSync(join(SRC, 'lib/auth/secure-storage.ts'), 'utf8');
    const keys = [...text.matchAll(/'(nexa\.[\w.]+)'/g)].map((m) => m[1]!);
    expect(keys).toContain('nexa.lock.pin');
    for (const key of keys) __keychain.set(key, 'x');
    await secureStorage.clearSession();
    expect([...__keychain.keys()].sort()).toEqual([
      'nexa.device.id',
      'nexa.earnings.hideAmounts', // hiding is the safe side for whoever comes next
      'nexa.notifications.ask',
    ]);
  });
});
