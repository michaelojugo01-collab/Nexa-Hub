import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { resetColdStartForTests } from '@/features/notifications/NotificationHost';
import { api, mockChat, mockServer } from '@/lib/api/client';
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

describe('chat safety, photos and pushes', () => {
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

  it('a risky message carries the server’s warning, and reporting it takes two taps', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_scam');
    const scam = (await api.listMessages('cnv_fx_scam')).data[0]!;
    expect(await find(`message-${scam.id}-flag`)).toHaveTextContent(/Never pay outside Nexa Hub/);
    await fireEvent.press(screen.getByTestId(`message-${scam.id}-flag-report`));
    await elapse(600);
    await fireEvent.press(await find('chat-report-scam'));
    await fireEvent.press(screen.getByTestId('chat-report-send'));
    await waitFor(() =>
      expect(useToastStore.getState().current?.message).toMatch(/Our team will look/),
    );
    expect(await mockChat!.reportsOf('usr_chidi')).toEqual([
      expect.objectContaining({ target: { type: 'message', id: scam.id }, reason: 'scam' }),
    ]);
  });

  it('order cards link the buyer to the order and to Report a problem', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_adaeze');
    const card = (await api.listMessages('cnv_fx_adaeze')).data.find((m) => m.order)!;
    await fireEvent.press(await find(`message-${card.id}-order-report`));
    await waitFor(() => expect(screen).toHavePathname('/orders/ord_fx_c_waiting/report'));
  });

  it('block from chat info: hidden from the list, they can’t write, Privacy shows it; unblock', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_ngozi');
    await fireEvent.press(await find('chat-info-open'));
    await elapse(600);
    expect(await find('chat-info-safety')).toHaveTextContent(/keep payments inside Nexa Hub/);
    await fireEvent.press(screen.getByTestId('chat-info-block'));
    await fireEvent.press(await find('chat-info-block-confirm'));
    await waitFor(async () =>
      expect((await api.listConversations()).data.map((c) => c.id)).not.toContain('cnv_fx_ngozi'),
    );
    expect(await mockChat!.receiveFrom('usr_ngozi', 'usr_chidi', 'Hello?')).toBeNull();
    await act(async () => appRouter.push('/account/privacy'));
    expect(await find('privacy-blocked-usr_ngozi')).toHaveTextContent(/Ngozi Eze/);
    await fireEvent.press(screen.getByTestId('privacy-unblock-usr_ngozi'));
    expect(await find('privacy-blocked-empty')).toBeTruthy();
    expect((await api.listConversations()).data.map((c) => c.id)).toContain('cnv_fx_ngozi');
  });
});
