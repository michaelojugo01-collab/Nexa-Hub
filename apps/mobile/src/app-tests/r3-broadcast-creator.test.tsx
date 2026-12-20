import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockMemberships, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R3 Part B, broadcast (creator). The audience and its count are the server's; the confirm
 * repeats them; a changed count is refused and shown before sending again. One message per
 * key, so a retry never sends twice.
 */
const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('broadcast, creator (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('memberships', true);
    useFlagOverrides.getState().setOverride('broadcast', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('an empty message is caught before anything is sent', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/broadcast');
    await fireEvent.press(await screen.findByTestId('broadcast-send', {}, T));
    expect(await screen.findByText('Write a message first.', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('broadcast-confirm-send')).toBeNull();
  });

  it('lists what was sent with the server’s reads', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/broadcasts');
    expect(await screen.findByTestId('broadcast-bc_fx_ad_3', {}, T)).toBeTruthy();
    expect(screen.getByTestId('broadcast-bc_fx_ad_3-reads')).toHaveTextContent(
      /Read by \d+ of \d+/,
    );
  });

  it('sends to the server’s audience after a confirm; a changed count is shown first', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/broadcast');
    await screen.findByTestId('broadcast-audience-label', {}, T);
    await waitFor(
      () =>
        expect(screen.getByTestId('broadcast-audience-label')).toHaveTextContent(/All 12 members/),
      T,
    );
    await fireEvent.changeText(screen.getByTestId('broadcast-body-field'), 'New prints on Friday!');
    await fireEvent.press(screen.getByTestId('broadcast-send'));
    await screen.findByTestId('broadcast-confirm', {}, T);
    await elapse(600);
    expect(screen.getByTestId('broadcast-confirm-to')).toHaveTextContent(/To: All 12 members/);

    // Chidi's grace ends while the creator is looking at the confirm: the server refuses.
    await act(async () => {
      await mockMemberships!.devEndGrace('sub_fx_chidi_ad');
    });
    await fireEvent.press(screen.getByTestId('broadcast-confirm-send'));
    expect(await screen.findByTestId('broadcast-confirm-changed', {}, T)).toBeTruthy();
    await waitFor(
      () =>
        expect(screen.getByTestId('broadcast-confirm-to')).toHaveTextContent(/To: All 11 members/),
      T,
    );
    expect(
      (await api.listMyBroadcasts()).data.some((b) => b.body === 'New prints on Friday!'),
    ).toBe(false);

    await fireEvent.press(screen.getByTestId('broadcast-confirm-send'));
    await waitFor(async () => {
      const sent = (await api.listMyBroadcasts()).data.filter(
        (b) => b.body === 'New prints on Friday!',
      );
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ recipients: 11, audienceLabel: 'All 11 members' });
    }, T);
  });
});
