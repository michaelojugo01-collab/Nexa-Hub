import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { applyMe } from '@/features/profile/use-me';
import { api, mockServer } from '@/lib/api/client';
import { blockGuidance } from '@/lib/guidance/store';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  // The imperative router exists only after the first screen has rendered.
  await screen.findByTestId('home-screen', {}, { timeout: 10_000 });
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('Guidance tips', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  afterEach(async () => {
    blockGuidance('test-sheet', false);
    await act(async () => {});
  });

  it('the Messages "New" card shows to a new person and goes away for good when closed', async () => {
    await signInAs('+2348093330011');
    applyMe(await api.updateMe({ displayName: 'Kemi Bello', username: 'kemi_bello' }));
    await openApp('/messages');
    const card = await screen.findByTestId('messages-intro-tip', {}, { timeout: 10_000 });
    expect(card).toHaveTextContent(/Chat with sellers and buyers here/);
    await fireEvent.press(screen.getByTestId('messages-intro-tip-dismiss'));
    await waitFor(() => expect(screen.queryByTestId('messages-intro-tip')).toBeNull());
    await waitFor(async () =>
      expect((await api.getOnboarding()).dismissed).toContain('tip:messages-tab'),
    );
  });
});
