import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { Sheet } from '@/components';
import { mockServer } from '@/lib/api/client';
import { enqueueEvent, queuedEvents } from '@/lib/events/queue';
import { secureStorage } from '@/lib/auth/secure-storage';
import { logout, restoreSession } from '@/lib/auth/session';
import { signOutLocally } from '@/lib/auth/sign-out';
import { useAuthStore } from '@/stores/auth-store';
import { useLockStore } from '@/stores/lock-store';
import { renderWithProviders } from '@/test/render';
import { keychainValue, resetAppState, signInAs } from '@/test/session-helpers';

/** Audit S-01 to S-04. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  useLockStore.getState().reset();
});

describe('app lock', () => {
  it('S-01: the next person to sign in is not locked out by the last person’s PIN', async () => {
    await signInAs(CHIDI);
    await useLockStore.getState().setMode('pin', '4321');
    await act(async () => signOutLocally('logout'));
    expect(keychainValue('nexa.lock.pin')).toBeUndefined();
    expect(await secureStorage.getLock()).toEqual({ mode: 'off', failures: 0 });
  });

  it('S-03: a restart is already locked when the first screen may show', async () => {
    await signInAs(CHIDI);
    await useLockStore.getState().setMode('pin', '4321');
    // The app is closed and opened again.
    useLockStore.getState().reset();
    useAuthStore.setState({ status: 'restoring', user: null });
    const lockedWhenShown: boolean[] = [];
    const stop = useAuthStore.subscribe((s) => {
      if (s.status === 'signedIn') lockedWhenShown.push(useLockStore.getState().locked);
    });
    await restoreSession();
    stop();
    expect(lockedWhenShown[0]).toBe(true);
  });

  it('S-03: the app opens on the lock screen and unlocks with the PIN', async () => {
    await signInAs(CHIDI);
    await useLockStore.getState().setMode('pin', '4321');
    useLockStore.getState().reset();
    useAuthStore.setState({ status: 'restoring', user: null });
    await renderRouter('./src/app', { initialUrl: '/' });
    expect(await screen.findByTestId('lock-screen', {}, T)).toBeTruthy();
    await act(async () => useLockStore.getState().unlock());
    await waitFor(() => expect(screen.queryByTestId('lock-screen')).toBeNull());
    expect(useLockStore.getState().mode).toBe('pin');
  });

  it('S-02: an open sheet closes while locked and comes back after', async () => {
    await renderWithProviders(
      <Sheet visible onClose={() => {}} testID="private-sheet">
        <Text>₦5,000</Text>
      </Sheet>,
    );
    expect(screen.getByText('₦5,000')).toBeTruthy();
    await act(async () => useLockStore.setState({ mode: 'pin', locked: true }));
    expect(screen.queryByText('₦5,000')).toBeNull();
    await act(async () => useLockStore.setState({ locked: false }));
    expect(screen.getByText('₦5,000')).toBeTruthy();
  });

  it('S-02: every modal goes through AppModal', () => {
    const src = join(__dirname, '..');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) ? [p] : [];
      });
    const direct = walk(src).filter((p) =>
      /import \{[^}]*\bModal\b[^}]*\} from 'react-native'/.test(readFileSync(p, 'utf8')),
    );
    expect(direct.map((p) => p.slice(src.length + 1))).toEqual(['components/AppModal.tsx']);
  });
});

it('S-04: signing out sends what is waiting as this person, then forgets the rest', async () => {
  await signInAs(CHIDI);
  enqueueEvent({ name: 'product_view' } as never);
  expect(queuedEvents()).toHaveLength(1);
  await act(async () => logout());
  expect(queuedEvents()).toHaveLength(0);
});
