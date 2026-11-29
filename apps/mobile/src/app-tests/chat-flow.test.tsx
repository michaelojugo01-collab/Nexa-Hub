import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockChat, mockServer } from '@/lib/api/client';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
// Online/offline the way the screens see it, switchable from the test.
jest.mock('@/lib/use-online', () => {
  const { create } = require('zustand');
  const mockStore = create(() => ({ online: true }));
  return {
    useOnline: () => mockStore((s: { online: boolean }) => s.online),
    __online: mockStore,
  };
});
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const TUNDE = '+2348066660000';

const setOnline = (online: boolean) =>
  (
    jest.requireMock('@/lib/use-online') as {
      __online: { setState: (s: { online: boolean }) => void };
    }
  ).__online.setState({ online });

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

async function type(text: string) {
  await fireEvent.changeText(await find('chat-input'), text);
}

async function sendTyped(text: string) {
  await type(text);
  await fireEvent.press(screen.getByTestId('chat-send'));
  await elapse(300);
}

describe('chat (owner’s addition)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    setOnline(true);
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('the Messages tab: chats and requests, previews, unread, and the badge count', async () => {
    await signInAs(CHIDI);
    await openApp('/messages');
    expect(await find('chat-row-cnv_fx_adaeze-preview')).toHaveTextContent('Photo');
    expect(screen.getByTestId('chat-row-cnv_fx_adaeze-unread')).toHaveTextContent('1');
    expect(screen.getByTestId('messages-requests-count')).toHaveTextContent('2');
    expect(await api.getChatUnreadCount()).toEqual({ chats: 1, requests: 2 });
    await fireEvent.press(screen.getByTestId('messages-tab-requests'));
    expect(await find('chat-row-cnv_fx_request')).toBeTruthy();
    expect(screen.getByTestId('chat-row-cnv_fx_scam')).toBeTruthy();
    // No phone numbers or emails anywhere in the list.
    expect(screen.queryAllByText(/\+234|@example\.com/)).toHaveLength(0);
  });

  it('from a store, a product and an order: the same chat each time, with the card attached', async () => {
    await signInAs(TUNDE);
    await openApp('/store/amakaskincare');
    await fireEvent.press(await find('store-message'));
    expect(await find('chat-screen')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('chat-title')).toHaveTextContent('Amaka Skincare'),
    );
    await sendTyped('Hello! Do you ship outside Lagos?');
    const amakaChat = async () =>
      (await api.listConversations()).data.filter((c) => c.other.store?.slug === 'amakaskincare');
    await waitFor(async () => expect(await amakaChat()).toHaveLength(1));
    const first = (await amakaChat())[0]!;
    expect(first.request).toBeNull(); // buyer → store: straight to the seller's chats

    await act(async () => appRouter.push('/product/amakaskincare/shea-butter-skincare-guide'));
    await fireEvent.press(await find('product-ask-seller'));
    expect(await find('chat-card-chip')).toBeTruthy();
    await sendTyped('Is this one for dry skin?');
    await waitFor(async () => {
      const msgs = (await api.listMessages(first.id)).data;
      expect(msgs[0]).toMatchObject({
        text: 'Is this one for dry skin?',
        product: { productId: 'prd_006' },
      });
    });
    expect((await amakaChat()).map((c) => c.id)).toEqual([first.id]);
    expect(
      await find(`message-${(await api.listMessages(first.id)).data[0]!.id}-product`),
    ).toBeTruthy();
  });

  it('message requests: accept moves it to Chats; delete removes it; the sender gets 3 messages', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_request');
    expect(await find('chat-request-bar')).toHaveTextContent(/Tolu Adeyemi wants to message you/);
    expect(screen.queryByTestId('chat-input')).toBeNull();
    await fireEvent.press(screen.getByTestId('chat-request-accept'));
    await waitFor(() => expect(screen.queryByTestId('chat-request-bar')).toBeNull());
    expect(await find('chat-input')).toBeTruthy();
    expect((await api.getConversation('cnv_fx_request')).folder).toBe('chats');
    await api.declineConversation('cnv_fx_scam');
    expect((await api.listConversations({ folder: 'requests' })).data).toHaveLength(0);

    // The sender's side: Tunde writes to Amaka's profile → a request, 3 messages max.
    await act(async () => {
      await signInAs(TUNDE);
    });
    const c = await api.openConversation({ to: { username: 'amaka' } });
    await act(async () => appRouter.push(`/chat/${c.id}`));
    expect(await find('chat-pending-notice')).toHaveTextContent(/3 more messages/);
    for (const t of ['Hi', 'Are you there?', 'Ok, last one']) await sendTyped(t);
    await waitFor(async () => expect((await api.getConversation(c.id)).canSend).toBe(false));
    await act(async () => appRouter.replace(`/chat/${c.id}`));
    expect(await find('chat-cannot-send')).toHaveTextContent(/once they accept/);
  });

  it('offline: the message waits, then Tap to retry sends it once', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_tunde');
    await find('chat-input');
    setOnline(false);
    useMockControl.setState({ offline: true });
    await elapse(100);
    expect(await find('chat-offline')).toBeTruthy();
    await sendTyped('Sent from the bus');
    const failed = await screen.findByText('Not sent. Tap to retry.', {}, { timeout: 10_000 });
    expect(failed).toBeTruthy();
    useMockControl.setState({ offline: false });
    setOnline(true); // back online: queued messages go out
    await waitFor(
      async () => {
        const msgs = (await api.listMessages('cnv_fx_tunde')).data;
        expect(msgs.filter((m) => m.text === 'Sent from the bus')).toHaveLength(1);
      },
      { timeout: 10_000 },
    );
    await waitFor(() => expect(screen.queryByText('Not sent. Tap to retry.')).toBeNull(), {
      timeout: 10_000,
    });
  });

  it('read receipts show Seen, and turning them off hides it both ways', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_tunde');
    await sendTyped('Thanks for the help!');
    await waitFor(async () =>
      expect((await api.listMessages('cnv_fx_tunde')).data[0]!.text).toBe('Thanks for the help!'),
    );
    const mine = (await api.listMessages('cnv_fx_tunde')).data[0]!;
    await act(async () => {
      await mockChat!.simulateReply('cnv_fx_tunde', 'usr_chidi', 'You’re welcome!'); // Tunde read it
    });
    await elapse(3500); // the open chat polls every 3 s
    // Seen sits under my newest message, which is now the one before Tunde's reply.
    expect(await find(`message-${mine.id}-status`)).toHaveTextContent('Seen');
    await api.updateChatSettings({ readReceipts: false });
    await elapse(3500);
    await waitFor(() =>
      expect(screen.getByTestId(`message-${mine.id}-status`)).toHaveTextContent('Sent'),
    );
  });

  it('unsend within 15 minutes; after that it isn’t offered', async () => {
    await signInAs(CHIDI);
    await openApp('/chat/cnv_fx_ngozi');
    await sendTyped('Wrong chat, sorry');
    await waitFor(async () =>
      expect((await api.listMessages('cnv_fx_ngozi')).data[0]!.text).toBe('Wrong chat, sorry'),
    );
    const m = (await api.listMessages('cnv_fx_ngozi')).data[0]!;
    await elapse(3500);
    await fireEvent(await find(`message-${m.id}-bubble`), 'longPress');
    await elapse(600);
    await fireEvent.press(await find('message-menu-unsend'));
    await waitFor(async () =>
      expect((await api.listMessages('cnv_fx_ngozi')).data[0]!.status).toBe('removed'),
    );
    await elapse(3500);
    expect(await find(`message-${m.id}-removed`)).toHaveTextContent('Message removed');

    // An older one: no Unsend in the menu (and the server would refuse it anyway).
    const old = (await api.listMessages('cnv_fx_ngozi')).data.find(
      (x) => x.fromMe && x.status !== 'removed',
    )!;
    await act(async () => {
      await mockChat!.ageMessage(old.id, 20 * 60_000);
    });
    await elapse(3500);
    await fireEvent(await find(`message-${old.id}-bubble`), 'longPress');
    await elapse(600);
    expect(await find('message-menu-copy')).toBeTruthy();
    expect(screen.queryByTestId('message-menu-unsend')).toBeNull();
  });
});
