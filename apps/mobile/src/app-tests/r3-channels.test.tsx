import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { hrefFor } from '@/features/notifications/targets';
import { api, mockMemberships, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R3 Part B, broadcast (fan): channels in Messages with the server's unread counts; a
 * channel is read only (no composer, no reply, no DM); opening it marks it read; after grace
 * ends the old messages are gone.
 */
const CHIDI = '+2348055550000'; // member of Adaeze Prints (grace) and Study Smart
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('creator channels, fan (R3)', () => {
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

  it('Creators folder: unread from the server; the channel is read only and marks read', async () => {
    await signInAs(CHIDI);
    await openApp('/messages');
    await fireEvent.press(await screen.findByTestId('messages-tab-creators', {}, T));
    expect(await screen.findByTestId('channel-adaezeprints-unread', {}, T)).toHaveTextContent('1');
    expect(screen.getByTestId('messages-creators-count')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('channel-adaezeprints'));
    expect(await screen.findByTestId('channel-message-bc_fx_ad_3', {}, T)).toBeTruthy();
    expect(screen.getByTestId('channel-read-only')).toHaveTextContent(
      /Only Adaeze Prints can post here\./,
    );
    // Read only: nothing to type into, no reply anywhere.
    expect(screen.queryAllByTestId(/-field$|composer|chat-input|reply/)).toHaveLength(0);
    expect(screen.getByTestId('channel-message-bc_fx_ad_3-link')).toBeTruthy();

    await waitFor(async () => {
      const page = await api.listMyChannels();
      expect(page.data.find((c) => c.store.slug === 'adaezeprints')?.unread).toBe(0);
    }, T);
  });

  it('after grace ends the channel shows Re-join, not the old messages', async () => {
    await signInAs(CHIDI);
    await act(async () => {
      await mockMemberships!.devEndGrace('sub_fx_chidi_ad');
    });
    await openApp('/channels/adaezeprints');
    expect(await screen.findByTestId('channel-locked', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('channel-message-bc_fx_ad_3')).toBeNull();
  });

  it('a broadcast notification opens the channel', () => {
    expect(hrefFor({ type: 'channel', id: 'adaezeprints' })).toBe('/channels/adaezeprints');
    expect(hrefFor({ type: 'channel' })).toBe('/messages');
  });
});
