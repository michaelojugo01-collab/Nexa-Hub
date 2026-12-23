import { readFileSync } from 'fs';
import { join } from 'path';

import { randomUUID } from 'expo-crypto';

import { secureStorage } from '@/lib/auth/secure-storage';

const { __keychain } = jest.requireMock<{ __keychain: Map<string, string> }>('@/lib/auth/keychain');

/** Audit S-09: refresh tokens are tied to this ID, so nobody may be able to guess it. */
describe('device ID (S-09)', () => {
  beforeEach(() => {
    __keychain.clear();
    jest.mocked(randomUUID).mockClear();
  });

  it('comes from the secure random source, once per install', async () => {
    const id = await secureStorage.getDeviceId();
    expect(id).toMatch(/^dev_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(await secureStorage.getDeviceId()).toBe(id);
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });

  it('another install gets another ID', async () => {
    const first = await secureStorage.getDeviceId();
    __keychain.clear();
    expect(await secureStorage.getDeviceId()).not.toBe(first);
  });

  it('an ID already on the phone is kept, so nobody is signed out', async () => {
    __keychain.set('nexa.device.id', 'dev_older');
    expect(await secureStorage.getDeviceId()).toBe('dev_older');
  });

  it('nothing in session storage uses Math.random', () => {
    const file = join(__dirname, '../lib/auth/secure-storage.ts');
    expect(readFileSync(file, 'utf8')).not.toContain('Math.random');
  });
});
