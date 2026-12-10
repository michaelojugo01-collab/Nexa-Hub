import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * F13 hard rule: a BVN or NIN is never stored on the phone, logged, tracked or kept in a cache.
 * The verification feature (not its tests) may not use any of the ways the app keeps or reports
 * data, and the number may only go into the one request in `tier1-request.ts`.
 */
const dir = join(__dirname, '..', 'features', 'verification');
const sources = readdirSync(dir)
  .filter((n) => /\.(ts|tsx)$/.test(n))
  .map((n) => ({ name: n, text: readFileSync(join(dir, n), 'utf8') }));

const forbidden: { name: string; pattern: RegExp }[] = [
  { name: 'logging', pattern: /\blogger\.|console\./ },
  { name: 'analytics or behaviour events', pattern: /\btrack\(|lib\/analytics|lib\/events/ },
  { name: 'phone storage', pattern: /AsyncStorage|secure-storage|SecureStore|expo-sqlite/ },
  { name: 'a zustand store', pattern: /from 'zustand'|stores\// },
  { name: 'react-hook-form', pattern: /react-hook-form/ },
];

describe('BVN / NIN handling (source scan)', () => {
  it.each(forbidden)('the verification feature never uses $name', ({ pattern }) => {
    // The toast store (a passing message, never the number) is the one store allowed.
    const hits = sources
      .filter((s) => pattern.test(s.text.replace(/@\/stores\/toast-store/g, '')))
      .map((s) => s.name);
    expect(hits).toEqual([]);
  });

  it('sends the number only through sendTier1Request, never through a TanStack mutation', () => {
    const callers = sources.filter((s) => /startTier1Verification/.test(s.text)).map((s) => s.name);
    expect(callers).toEqual(['tier1-request.ts']);
    const tier1 = sources.find((s) => s.name === 'Tier1Screen.tsx')!.text;
    expect(tier1).not.toMatch(/useMutation/);
  });
});
