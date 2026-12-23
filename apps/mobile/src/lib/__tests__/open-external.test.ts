import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Linking } from 'react-native';

import { isSafeLink, openExternal } from '@/lib/open-external';
import { mapIncomingLink, needsAccount } from '@/lib/incoming-link';
import { useToastStore } from '@/stores/toast-store';

const SRC = join(__dirname, '../..');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n.includes('test') ? [] : files(p);
    return /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });

describe('links out of the app (S-06)', () => {
  it('only https with a real host is safe', () => {
    for (const ok of ['https://drive.google.com/x?y=1#z', 'https://wa.me/234']) {
      expect(isSafeLink(ok)).toBe(true);
    }
    for (const bad of [
      'http://example.com',
      'javascript:alert(1)',
      'intent://scan#Intent;end',
      'nexahub://account',
      'https://user@evil.com',
      'https://good.com@evil.com/',
      'https://localhost',
      'file:///etc/passwd',
      '',
    ]) {
      expect(isSafeLink(bad)).toBe(false);
    }
  });

  it('refuses a bad link with a message and never hands it to the phone', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    await expect(openExternal('intent://x')).resolves.toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(JSON.stringify(useToastStore.getState())).toContain('isn’t safe');
    await expect(openExternal('https://example.com/a')).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith('https://example.com/a');
  });

  it('every link opens through openExternal', () => {
    // Our own wa.me address; a signed file address from the server (web build only).
    const allowed = ['lib/open-external.ts', 'lib/share.ts', 'features/services/order-files.ts'];
    const bad = files(SRC).filter(
      (f) =>
        !allowed.some((a) => f.endsWith(a)) &&
        /Linking\.openURL|openBrowserAsync/.test(readFileSync(f, 'utf8')),
    );
    expect(bad).toEqual([]);
  });

  it('screens with an account number, ID or documents block screenshots (S-07)', () => {
    for (const f of [
      'features/earnings/BankAccountScreen.tsx',
      'features/campus/StudentIdScreen.tsx',
      'features/verification/DocumentsScreen.tsx',
    ]) {
      expect(readFileSync(join(SRC, f), 'utf8')).toMatch(/useSecureScreen\('nexa-/);
    }
  });
});

describe('links that need an account (B-11)', () => {
  it('the list matches the signed-in screens in the root layout', () => {
    const layout = readFileSync(join(SRC, 'app/_layout.tsx'), 'utf8');
    const signedIn = layout
      .split('guard={signedIn && !onboarding}')[1]!
      .split('</Stack.Protected>')[0]!;
    const names = [...signedIn.matchAll(/name="([^"]+)"/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) expect(needsAccount(`/${name}/x`)).toBe(true);
  });

  it('public pages don’t', () => {
    expect(needsAccount(mapIncomingLink('https://nexahub.app/adaezeprints'))).toBe(false);
    expect(needsAccount('/')).toBe(false);
  });
});
