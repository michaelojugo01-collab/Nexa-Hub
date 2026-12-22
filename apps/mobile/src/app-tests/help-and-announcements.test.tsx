import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  // The imperative router exists only after the first screen has rendered.
  await screen.findByTestId('home-screen', {}, { timeout: 10_000 });
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600);
  });
}

describe('Help and tips, and announcements', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.getState().setOverride('memberships', undefined);
  });

  afterEach(async () => {
    useFlagOverrides.getState().setOverride('memberships', undefined);
    await act(async () => {});
  });

  it('Help shows the server’s guides, the buying sheet, and replays tips', async () => {
    await signInAs(CHIDI);
    await openApp('/account/help');
    await fireEvent.press(await screen.findByTestId('help-guide-refunds', {}, { timeout: 10_000 }));
    expect(await screen.findByTestId('help-guide-sheet-step-2')).toHaveTextContent(
      /always the full price/,
    );
    await settle();

    await fireEvent.press(screen.getByTestId('help-guide-buying'));
    expect(await screen.findByTestId('help-trust-sheet-refund')).toHaveTextContent(/7 days/);
    expect(screen.getByTestId('help-trust-sheet-continue')).toHaveTextContent('Close');
    await settle();
    await fireEvent.press(screen.getByTestId('help-trust-sheet-continue'));
    await settle();

    // Chidi is past onboarding (every tip dismissed): Replay tips brings them back.
    expect((await api.getOnboarding()).dismissed).toContain('tip:library-first-item');
    await fireEvent.press(screen.getByTestId('help-replay-tips'));
    await waitFor(async () =>
      expect((await api.getOnboarding()).dismissed.some((k) => k.startsWith('tip:'))).toBe(false),
    );
  });

  it('shows one announcement only while its flag is on; closing it is for good', async () => {
    await signInAs(CHIDI);
    await openApp('/messages');
    await screen.findByTestId('messages-screen', {}, { timeout: 10_000 });
    await settle();
    expect(screen.queryByTestId('announcement-ann-broadcast')).toBeNull();

    // R3: the Messages card comes with `broadcast` (memberships' card is on the Store tab).
    await act(async () => {
      useFlagOverrides.getState().setOverride('memberships', true);
      useFlagOverrides.getState().setOverride('broadcast', true);
    });
    expect(
      await screen.findByTestId('announcement-ann-broadcast', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/Updates from creators you support/);
    await fireEvent.press(screen.getByTestId('announcement-ann-broadcast-close'));
    await waitFor(() => expect(screen.queryByTestId('announcement-ann-broadcast')).toBeNull());
    await waitFor(async () =>
      expect((await api.getOnboarding()).dismissed).toContain('announcement:ann-broadcast'),
    );
  });
});
