import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient } from '@nexa/api-contract';

import { MockAuthServer } from '../auth/server';
import { MockChatServer } from '../chat/server';
import { MOCK_OTP_CODE } from '../fixtures';
import { MockLibraryServer } from '../library/server';
import { createMockFetch } from '../mock-fetch';
import { MockNotificationServer } from '../notifications/server';
import { MockOrderServer } from '../orders/server';
import { memoryPersistence } from '../persistence';
import { MockProductServer } from '../products/server';
import { MockStoreServer } from '../stores/server';

/** Chat rules (owner's addition): the server decides who can message whom and what's risky. */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const TUNDE = '+2348066660000';
const MIN = 60_000;

function setup() {
  let now = Date.parse('2026-11-29T09:00:00Z');
  const clock = () => now;
  const p = () => memoryPersistence();
  const auth = new MockAuthServer({ persistence: p(), accessTokenTtlSec: 1e9, now: clock });
  const stores = new MockStoreServer({ auth, persistence: p(), now: clock });
  const products = new MockProductServer({ auth, stores, persistence: p(), now: clock });
  const library = new MockLibraryServer({ auth, stores, products, persistence: p(), now: clock });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: p(),
    now: clock,
  });
  const chat = new MockChatServer({ auth, stores, orders, persistence: p(), now: clock });
  const notifications = new MockNotificationServer({
    auth,
    orders,
    chat,
    persistence: p(),
    now: clock,
  });
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    chat,
    notifications,
  });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    const api = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    return Object.assign(api, { userId: s.user.id });
  }
  let n = 0;
  const key = () => `client-msg-${String(++n).padStart(4, '0')}`;
  return { as, chat, notifications, key, tick: (ms: number) => (now += ms) };
}

async function code(promise: Promise<unknown>) {
  try {
    await promise;
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

describe('mock chat', () => {
  it('fixtures: chats and requests, previews, unread, store context, never phone or email', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const chats = await chidi.listConversations();
    expect(chats.data.map((c) => c.id)).toEqual(['cnv_fx_adaeze', 'cnv_fx_ngozi', 'cnv_fx_tunde']);
    const adaeze = chats.data[0]!;
    expect(adaeze).toMatchObject({
      other: {
        displayName: 'Adaeze Okafor',
        store: { slug: 'adaezeprints', name: 'Adaeze Prints' },
      },
      lastMessage: { preview: 'Photo', fromMe: false },
      unreadCount: 1,
    });
    const requests = await chidi.listConversations({ folder: 'requests' });
    expect(requests.data.map((c) => c.id).sort()).toEqual(['cnv_fx_request', 'cnv_fx_scam']);
    expect(await chidi.getChatUnreadCount()).toEqual({ chats: 1, requests: 2 });
    expect(JSON.stringify([chats, requests])).not.toMatch(/\+234|@example\.com/);
    // The seller sees the buyer, not her own store.
    const her = await as(ADAEZE);
    const fromHer = (await her.listConversations()).data.find((c) => c.id === 'cnv_fx_adaeze')!;
    expect(fromHer.other).toMatchObject({ displayName: 'Chidi Nwosu', store: null });
  });

  it('buyer → store goes straight to chats; any other first contact is a request (3 messages max)', async () => {
    const { as, key } = setup();
    const amaka = await as(AMAKA);
    const tunde = await as(TUNDE);
    const toStore = await tunde.openConversation({ to: { storeSlug: 'amakaskincare' } });
    expect(toStore.request).toBeNull();
    expect((await tunde.openConversation({ to: { storeSlug: 'amakaskincare' } })).id).toBe(
      toStore.id,
    );
    expect(await code(amaka.openConversation({ to: { storeSlug: 'amakaskincare' } }))).toBe(
      'CANNOT_MESSAGE_SELF',
    );

    const chidi = await as(CHIDI);
    const dm = await chidi.openConversation({ to: { userId: amaka.userId } });
    expect(dm.request).toEqual({ fromMe: true, messagesLeft: 3 });
    for (let i = 0; i < 3; i++)
      await chidi.sendMessage(dm.id, { clientMessageId: key(), text: `hi ${i}` });
    expect(await code(chidi.sendMessage(dm.id, { clientMessageId: key(), text: 'again' }))).toBe(
      'REQUEST_LIMIT_REACHED',
    );
    const theirs = await amaka.listConversations({ folder: 'requests' });
    expect(theirs.data.map((c) => c.id)).toContain(dm.id);
    // No "Seen" before it's accepted.
    await amaka.markConversationRead(dm.id, (await amaka.listMessages(dm.id)).data[0]!.id);
    expect((await chidi.listMessages(dm.id)).data[0]!.status).toBe('sent');
    // Writing back accepts it.
    await amaka.sendMessage(dm.id, { clientMessageId: key(), text: 'Hello Chidi' });
    expect((await chidi.getConversation(dm.id)).request).toBeNull();
    expect((await chidi.sendMessage(dm.id, { clientMessageId: key(), text: 'Great' })).status).toBe(
      'sent',
    );
  });

  it('accept, decline, and the same clientMessageId never sends twice', async () => {
    const { as, key } = setup();
    const chidi = await as(CHIDI);
    const accepted = await chidi.acceptConversation('cnv_fx_request');
    expect(accepted).toMatchObject({ folder: 'chats', request: null });
    await chidi.declineConversation('cnv_fx_scam');
    expect((await chidi.listConversations({ folder: 'requests' })).data).toHaveLength(0);
    const k = key();
    const a = await chidi.sendMessage('cnv_fx_tunde', { clientMessageId: k, text: 'One' });
    const b = await chidi.sendMessage('cnv_fx_tunde', { clientMessageId: k, text: 'One' });
    expect(b.id).toBe(a.id);
    expect(
      (await chidi.listMessages('cnv_fx_tunde')).data.filter((m) => m.text === 'One'),
    ).toHaveLength(1);
  });

  it('flags risky messages for both sides; the app only shows the server’s words', async () => {
    const { as, key } = setup();
    const chidi = await as(CHIDI);
    const scam = (await chidi.listMessages('cnv_fx_scam')).data[0]!;
    expect(scam.flag).toMatchObject({ kind: 'off_platform_payment' });
    expect(scam.flag!.message).toMatch(/Never pay outside Nexa Hub/);
    const sent = await chidi.sendMessage('cnv_fx_ngozi', {
      clientMessageId: key(),
      text: 'Chat me on WhatsApp 08031234567',
    });
    expect(sent.flag?.kind).toBe('contact_details');
    const ngozi = await as('+2348044440000');
    const seenByHer = (await ngozi.listMessages('cnv_fx_ngozi')).data[0]!;
    expect(seenByHer.flag?.kind).toBe('contact_details');
    expect(
      (await chidi.sendMessage('cnv_fx_ngozi', { clientMessageId: key(), text: 'Thanks!' })).flag,
    ).toBeNull();
  });

  it('read receipts: Seen when both have them on; off stops both ways', async () => {
    const { as, key } = setup();
    const chidi = await as(CHIDI);
    const adaeze = await as(ADAEZE);
    const m = await chidi.sendMessage('cnv_fx_adaeze', {
      clientMessageId: key(),
      text: 'Any update?',
    });
    await adaeze.markConversationRead('cnv_fx_adaeze', m.id);
    expect((await chidi.listMessages('cnv_fx_adaeze')).data[0]!.status).toBe('seen');
    await adaeze.updateChatSettings({ readReceipts: false });
    expect((await chidi.listMessages('cnv_fx_adaeze')).data[0]!.status).toBe('sent');
    await adaeze.updateChatSettings({ readReceipts: true });
    await chidi.updateChatSettings({ readReceipts: false });
    expect((await chidi.listMessages('cnv_fx_adaeze')).data[0]!.status).toBe('sent');
  });

  it('unsend within 15 minutes for both sides, refused after', async () => {
    const { as, key, tick } = setup();
    const chidi = await as(CHIDI);
    const m = await chidi.sendMessage('cnv_fx_tunde', { clientMessageId: key(), text: 'Oops' });
    const removed = await chidi.unsendMessage(m.id);
    expect(removed).toMatchObject({ status: 'removed', text: null });
    const tunde = await as(TUNDE);
    expect((await tunde.listMessages('cnv_fx_tunde')).data[0]).toMatchObject({
      status: 'removed',
      text: null,
    });
    expect((await tunde.getConversation('cnv_fx_tunde')).lastMessage?.preview).toBe(
      'Message removed',
    );
    const late = await chidi.sendMessage('cnv_fx_tunde', { clientMessageId: key(), text: 'Late' });
    tick(16 * MIN);
    expect(await code(chidi.unsendMessage(late.id))).toBe('UNSEND_WINDOW_PASSED');
    expect(await code(tunde.unsendMessage(late.id))).toBe('NOT_FOUND');
  });

  it('block works both ways, never says "blocked", and unblock restores', async () => {
    const { as, key } = setup();
    const chidi = await as(CHIDI);
    const ngozi = await as('+2348044440000');
    await chidi.blockUser(ngozi.userId);
    expect((await chidi.listConversations()).data.map((c) => c.id)).not.toContain('cnv_fx_ngozi');
    const err = await ngozi
      .sendMessage('cnv_fx_ngozi', { clientMessageId: key(), text: 'Hello?' })
      .catch((e: ApiError) => e);
    expect(err).toMatchObject({ code: 'RECIPIENT_UNAVAILABLE' });
    expect((err as ApiError).message).not.toMatch(/block/i);
    expect(
      await code(chidi.sendMessage('cnv_fx_ngozi', { clientMessageId: key(), text: 'x' })),
    ).toBe('RECIPIENT_UNAVAILABLE');
    expect((await chidi.listBlocks()).data.map((b) => b.userId)).toEqual([ngozi.userId]);
    await chidi.unblockUser(ngozi.userId);
    expect(
      (await ngozi.sendMessage('cnv_fx_ngozi', { clientMessageId: key(), text: 'Hi again' }))
        .status,
    ).toBe('sent');
  });

  it('cards, photos and reports', async () => {
    const { as, key, chat } = setup();
    const chidi = await as(CHIDI);
    const card = await chidi.sendMessage('cnv_fx_tunde', {
      clientMessageId: key(),
      productId: 'prd_002',
    });
    expect(card.product).toMatchObject({ productId: 'prd_002', price: { amountKobo: 150000 } });
    expect(
      await code(
        chidi.sendMessage('cnv_fx_tunde', { clientMessageId: key(), orderId: 'ord_fx_c_waiting' }),
      ),
    ).toBe('ORDER_NOT_IN_CONVERSATION');
    const order = await chidi.sendMessage('cnv_fx_adaeze', {
      clientMessageId: key(),
      orderId: 'ord_fx_c_inside',
    });
    expect(order.order).toMatchObject({ orderId: 'ord_fx_c_inside', status: 'fulfilled' });

    expect(await code(chidi.requestChatUpload({ contentType: 'video/mp4', sizeBytes: 10 }))).toBe(
      'ATTACHMENT_TYPE_NOT_ALLOWED',
    );
    expect(
      await code(chidi.requestChatUpload({ contentType: 'image/png', sizeBytes: 11 * 2 ** 20 })),
    ).toBe('ATTACHMENT_TOO_LARGE');
    const t = await chidi.requestChatUpload({ contentType: 'image/jpeg', sizeBytes: 1000 });
    expect(
      await code(
        chidi.sendMessage('cnv_fx_tunde', { clientMessageId: key(), attachmentIds: [t.uploadId] }),
      ),
    ).toBe('VALIDATION_ERROR');
    await chat.receiveUpload(t.uploadId, 'file:///photo.jpg');
    const photo = await chidi.sendMessage('cnv_fx_tunde', {
      clientMessageId: key(),
      attachmentIds: [t.uploadId],
    });
    expect(photo.attachments).toHaveLength(1);
    expect(
      await code(
        chidi.sendMessage('cnv_fx_tunde', { clientMessageId: key(), text: 'x'.repeat(1001) }),
      ),
    ).toBe('MESSAGE_TOO_LONG');

    const scam = (await chidi.listMessages('cnv_fx_scam')).data[0]!;
    const r = await chidi.createReport({
      target: { type: 'message', id: scam.id },
      reason: 'scam',
    });
    expect(r).toMatchObject({ productId: null, reason: 'scam', status: 'received' });
    expect(await chat.reportsOf('usr_chidi')).toHaveLength(1);
  });

  it('a new message is a push only (never the inbox); muted chats and hidden previews', async () => {
    const { as, key, notifications } = setup();
    const chidi = await as(CHIDI);
    const adaeze = await as(ADAEZE);
    await adaeze.registerDevice({
      expoPushToken: 'ExponentPushToken[a]',
      platform: 'ios',
      appVersion: '1',
    });
    await chidi.sendMessage('cnv_fx_adaeze', { clientMessageId: key(), text: 'Is it fixed?' });
    const log = (await notifications.deliveryLog()).filter((r) => r.event === 'message_received');
    expect(Object.fromEntries(log.map((r) => [r.channel, r.result]))).toEqual({
      in_app: 'skipped',
      push: 'sent',
      email: 'skipped',
      sms: 'skipped',
    });
    // Hide amounts is on by default: no preview on the lock screen.
    expect(log[0]).toMatchObject({ title: 'Chidi', body: 'Sent you a message.' });
    expect(
      (await adaeze.listNotifications()).data.filter((n) => n.event === 'message_received'),
    ).toHaveLength(0);
    await adaeze.updateNotificationPreferences({ hideAmounts: false });
    await chidi.sendMessage('cnv_fx_adaeze', { clientMessageId: key(), text: 'Hello again' });
    const latest = (await notifications.deliveryLog()).find((r) => r.event === 'message_received')!;
    expect(latest.body).toBe('Chidi sent 2 messages.');
    await adaeze.updateConversation('cnv_fx_adaeze', { muted: true });
    const before = (await notifications.deliveryLog()).length;
    await chidi.sendMessage('cnv_fx_adaeze', { clientMessageId: key(), text: 'Muted?' });
    expect((await notifications.deliveryLog()).length).toBe(before);
  });
});
