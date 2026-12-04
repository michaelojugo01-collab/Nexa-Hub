import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockCompliance, mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

async function openApp() {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
}

async function find(id: string) {
  return screen.findByTestId(id, {}, { timeout: 10_000 });
}

const ADAEZE = '+2348031234567';

/** F13: a new version of a document covers the app until it is accepted (or sign out). */
describe('re-acceptance gate', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  it('v2 of the Terms: read what changed, accept, and the app opens again', async () => {
    await signInAs(ADAEZE);
    await mockCompliance!.publishNewVersion(['terms']);
    await openApp();

    expect(await find('legal-gate')).toBeOnTheScreen();
    expect(screen.getByTestId('legal-gate-draft')).toBeOnTheScreen();
    expect(screen.getByTestId('legal-gate-change-terms')).toHaveTextContent(/refunds/);
    expect(screen.queryByTestId('legal-gate-item-privacy')).toBeNull();

    await fireEvent.press(screen.getByTestId('legal-gate-read-terms'));
    expect(await find('legal-gate-doc-version')).toHaveTextContent(/^Version 2/);
    expect(screen.getByTestId('legal-gate-doc-draft')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('legal-gate-back'));

    await fireEvent.press(await find('legal-gate-accept'));
    await waitFor(() => expect(screen.queryByTestId('legal-gate')).toBeNull(), { timeout: 10_000 });
    expect(await find('home-screen')).toBeOnTheScreen();

    const mine = await api.listMyLegalAcceptances();
    expect(mine.data[0]).toMatchObject({ documentId: 'terms', version: 2 });
    expect((await api.getRequiredLegal()).data).toEqual([]);
  });

  it('Sign out instead of accepting', async () => {
    await signInAs(ADAEZE);
    await mockCompliance!.publishNewVersion(['privacy']);
    await openApp();
    await fireEvent.press(await find('legal-gate-sign-out'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedOut'), {
      timeout: 10_000,
    });
  });
});
