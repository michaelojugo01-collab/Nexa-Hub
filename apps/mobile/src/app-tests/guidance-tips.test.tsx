import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { useFunnelLog } from '@/lib/events/funnel-log';
import { useGuidanceDebug } from '@/lib/guidance/debug';
import { blockGuidance, useGuidance } from '@/lib/guidance/store';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const ADAEZE = '+2348031234567';
// The test renderer has no layout: give the target a place on screen.
const RECT = { x: 20, y: 200, width: 160, height: 80 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  // The imperative router exists only after the first screen has rendered.
  await screen.findByTestId('home-screen', {}, { timeout: 10_000 });
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function wait(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function replayTips() {
  // Help → Replay tips: fixture people have every tip dismissed.
  const { tips } = await api.getExplainers();
  await api.updateOnboarding({ restore: tips.map((t) => `tip:${t.id}`) });
}

describe('Guidance tips', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFunnelLog.getState().clear();
  });

  afterEach(async () => {
    blockGuidance('test-sheet', false);
    await act(async () => {});
  });

  it('points at its target once the screen settles; "Got it" is saved on the server', async () => {
    await signInAs(ADAEZE);
    await replayTips();
    useGuidance.getState().setTarget('earnings-pending', RECT);
    await openApp('/seller/earnings');
    await screen.findByTestId('earnings-pending-info', {}, { timeout: 10_000 });

    await wait(1_500);
    const bubble = await screen.findByTestId(
      'guidance-earnings-pending-bubble',
      {},
      { timeout: 5_000 },
    );
    // The server's words, with its date filled in.
    expect(bubble).toHaveTextContent(/Pending money becomes available on \w+, \d+ \w+ \d{4}\./);
    // Phase 5: the Dev panel's queue sees it too.
    await waitFor(() =>
      expect(useGuidanceDebug.getState().last?.tips).toContainEqual({
        id: 'earnings-pending',
        kind: 'spotlight',
        why: 'showing',
      }),
    );

    await fireEvent.press(screen.getByTestId('guidance-earnings-pending-done'));
    await waitFor(() => expect(screen.queryByTestId('guidance-earnings-pending')).toBeNull());
    await waitFor(async () =>
      expect((await api.getOnboarding()).dismissed).toContain('tip:earnings-pending'),
    );

    // Phase 5: the tip and the explainer are measured (ids only).
    const events = () => useFunnelLog.getState().entries.map((e) => [e.event, e.props]);
    expect(events()).toContainEqual([
      'tip_shown',
      { tipId: 'earnings-pending', kind: 'spotlight' },
    ]);
    expect(events()).toContainEqual(['tip_dismissed', { tipId: 'earnings-pending' }]);
    await fireEvent.press(screen.getByTestId('earnings-pending-info'));
    await waitFor(() =>
      expect(events()).toContainEqual([
        'explainer_opened',
        { explainerId: 'earnings_pending', screen: expect.stringContaining('earnings') },
      ]),
    );
  });
});
