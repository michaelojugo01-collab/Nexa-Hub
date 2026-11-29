import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { resetColdStartForTests } from '@/features/notifications/NotificationHost';
import { api, mockChat, mockNotifications, mockServer } from '@/lib/api/client';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockPick = jest.fn();
const mockPrepare = jest.fn();
jest.mock('@/features/stores/images/pick-image', () => ({
  pickImage: (...args: unknown[]) => mockPick(...args),
}));
jest.mock('@/features/stores/images/prepare-image', () => ({
  outputSize: {},
  prepareImage: (...args: unknown[]) => mockPrepare(...args),
}));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';

type NotificationsMock = {
  state: {
    status: string;
    canAskAgain: boolean;
    scheduled: { content: Record<string, unknown> }[];
  };
  tap: (content: Record<string, unknown>) => void;
};
const native = () =>
  (jest.requireMock('expo-notifications') as { __notifications: NotificationsMock })
    .__notifications;

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: url });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(800);
  });
  return rendered;
}

async function find(id: string) {
  return screen.findByTestId(id, {}, { timeout: 10_000 });
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('chat photos and pushes', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetColdStartForTests();
    mockPick.mockReset().mockResolvedValue({
      status: 'picked',
      image: { uri: 'file:///cache/photo.jpg', width: 1200, height: 900 },
    });
    mockPrepare.mockReset().mockResolvedValue({
      uri: 'file:///cache/chat.jpg',
      width: 1200,
      height: 900,
      sizeBytes: 200_000,
      contentType: 'image/jpeg',
    });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('photos: wrong type refused, a failed upload retries, then it sends', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_tunde');
    mockPick.mockResolvedValueOnce({ status: 'unsupported' });
    await fireEvent.press(await find('chat-add-photo'));
    expect(await find('chat-photo-error')).toHaveTextContent(/JPEG, PNG or WebP/);
    await fireEvent.press(screen.getByTestId('chat-add-photo'));
    await elapse(100);
    useMockControl.setState({ uploadsFail: true });
    await fireEvent.press(screen.getByTestId('chat-send'));
    await elapse(300);
    const failed = await screen.findByText(/Tap to retry/, {}, { timeout: 10_000 });
    useMockControl.setState({ uploadsFail: false });
    await fireEvent.press(failed);
    await waitFor(async () => {
      const newest = (await api.listMessages('cnv_fx_tunde')).data[0]!;
      expect(newest.attachments).toHaveLength(1);
    });
  });

  it('a new message is a push: it opens the chat; no toast for the chat you’re in; muted chats are quiet', async () => {
    native().state.status = 'granted';
    native().state.canAskAgain = false;
    await signInAs(ADAEZE);
    await openApp('/messages');
    await waitFor(
      async () => expect(await mockNotifications!.devicesOf('usr_adaeze')).toHaveLength(1),
      { timeout: 10_000 },
    );

    // Somewhere else in the app: a local push, its toast, and the badge.
    await act(async () => {
      await mockChat!.simulateReply('cnv_fx_adaeze', 'usr_adaeze', 'Is it fixed now?');
    });
    await waitFor(() => expect(native().state.scheduled.length).toBe(1));
    expect(native().state.scheduled[0]!.content).toMatchObject({
      title: 'Chidi',
      body: 'Sent you a message.', // previews hidden by default
    });
    await waitFor(() =>
      expect(useToastStore.getState().current?.message).toBe('Chidi — Sent you a message.'),
    );
    // Tapping the push opens the chat.
    await act(async () => native().tap(native().state.scheduled[0]!.content));
    await waitFor(() => expect(screen).toHavePathname('/chat/cnv_fx_adaeze'));

    // In that chat: the message appears, no toast.
    await act(async () => useToastStore.getState().hide());
    await act(async () => {
      await mockChat!.simulateReply('cnv_fx_adaeze', 'usr_adaeze', 'Hello?');
    });
    await waitFor(() => expect(native().state.scheduled.length).toBe(2));
    await elapse(200);
    expect(useToastStore.getState().current).toBeNull();

    // Muted: no push at all.
    await api.updateConversation('cnv_fx_adaeze', { muted: true });
    await act(async () => {
      await mockChat!.simulateReply('cnv_fx_adaeze', 'usr_adaeze', 'Still there?');
    });
    await elapse(500);
    expect(native().state.scheduled.length).toBe(2);
  });
});
