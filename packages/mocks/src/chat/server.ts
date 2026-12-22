import {
  CHAT_MESSAGE_MAX,
  CHAT_PHOTOS_MAX,
  CHAT_UNSEND_MINUTES,
  EVIDENCE_MAX_BYTES,
  isAllowedImageType,
  type Block,
  type ChatMessage,
  type ChatParticipant,
  type ChatSettings,
  type ChatUnreadCount,
  type Conversation,
  type Report,
  type UploadTicket,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { productRecords } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';

/**
 * Fake chat backend (owner's addition to the spec; all endpoints proposed). One-to-one chats
 * between any two people. The server decides everything: first contact is a message request
 * (except a buyer writing to a store), blocks work both ways and are never revealed, risky
 * messages are flagged with a warning, and rate limits are server-only.
 *
 * Defaults below are proposals, NOT FINAL (docs/decisions.md).
 */

/** Proposed: a message request's sender can send this many before it's accepted. */
export const REQUEST_MESSAGE_LIMIT = 3;
/** Server-only limits (never shown in the app). */
const NEW_CHATS_PER_DAY = 20;
const MESSAGES_PER_MINUTE = 30;

const MINUTE = 60_000;
const DAY = 86_400_000;

const FLAGS = {
  off_platform_payment:
    'Never pay outside Nexa Hub. Payments made outside the app have no buyer protection and can’t be refunded.',
  contact_details:
    'Be careful sharing phone numbers. Keep chats and payments inside Nexa Hub so you stay protected.',
  suspicious_link: 'Be careful with links from people you don’t know.',
} as const;
type FlagKind = keyof typeof FLAGS;

/** The server's risk rules (a real one would use a proper classifier). */
function flagOf(text: string | null): FlagKind | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (
    /\b\d{10}\b/.test(t) ||
    /(pay|send|transfer)\b.{0,30}\b(my|to)\b.{0,10}\b(account|acct|opay|palmpay|moniepoint|kuda)/.test(
      t,
    ) ||
    /\b(outside|off) (the )?app\b/.test(t)
  ) {
    return 'off_platform_payment';
  }
  if (/whatsapp|wa\.me|call me on|\+?234\s?\d{3}\s?\d{3}\s?\d{4}|\b0[789][01]\d{8}\b/.test(t)) {
    return 'contact_details';
  }
  if (/https?:\/\/(?!([a-z0-9-]+\.)?nexahub\.(app|ng))/.test(t)) return 'suspicious_link';
  return null;
}

type MessageRecord = {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string | null;
  text: string | null;
  attachmentIds: string[];
  productId: string | null;
  orderId: string | null;
  removed: boolean;
  flag: FlagKind | null;
  createdAt: number;
};

type ConversationRecord = {
  id: string;
  members: [string, string];
  /** Set when a buyer wrote to a store: the store's slug (its owner is the other member). */
  storeSlug: string | null;
  storeOwnerId: string | null;
  request: { from: string; state: 'pending' | 'accepted' | 'declined' } | null;
  muted: Record<string, boolean>;
  hidden: Record<string, boolean>;
  lastRead: Record<string, number>;
  createdAt: number;
  updatedAt: number;
};

type UploadRecord = {
  id: string;
  ownerId: string;
  contentType: string;
  uri: string | null;
  used: boolean;
};

type ReportRecord = {
  id: string;
  reporterId: string;
  target: { type: 'message' | 'conversation' | 'user'; id: string };
  reason: string;
  detail: string | null;
  createdAt: number;
};

type Db = {
  conversations: Record<string, ConversationRecord>;
  messages: Record<string, MessageRecord>;
  uploads: Record<string, UploadRecord>;
  /** `${blocker}:${blocked}` → when */
  blocks: Record<string, number>;
  settings: Record<string, ChatSettings>;
  reports: ReportRecord[];
  autoReply: boolean;
  seq: number;
};

/** People in the fixtures who have no account to sign in with. */
const GUESTS: Record<string, { displayName: string; username: string }> = {
  usr_tolu: { displayName: 'Tolu Adeyemi', username: 'tolu_reads' },
  usr_quickdeals: { displayName: 'Quick Deals NG', username: 'quickdeals_ng' },
};

export type ChatEvent = {
  toUserId: string;
  conversationId: string;
  senderName: string;
  preview: string;
  /** Unread messages from this sender in this chat (for "sent 3 messages"). */
  count: number;
};

export type MockChatServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders?: MockOrderServer;
  persistence: MockPersistence;
  now?: () => number;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });

export class MockChatServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;

  constructor(private readonly options: MockChatServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.db = this.fresh();
    options.auth.onReset(() => this.reset());
  }

  // ── Fixtures and storage ──────────────────────────────────────────────────

  private fresh(): Db {
    const now = this.now();
    const db: Db = {
      conversations: {},
      messages: {},
      uploads: {},
      blocks: {},
      settings: {},
      reports: [],
      autoReply: false,
      seq: 1,
    };
    const conv = (
      id: string,
      a: string,
      b: string,
      opts: { store?: [string, string]; request?: ConversationRecord['request']; agoMs: number },
    ) => {
      db.conversations[id] = {
        id,
        members: [a, b],
        storeSlug: opts.store?.[0] ?? null,
        storeOwnerId: opts.store?.[1] ?? null,
        request: opts.request ?? null,
        muted: {},
        hidden: {},
        lastRead: {},
        createdAt: now - opts.agoMs,
        updatedAt: now - opts.agoMs,
      };
    };
    let n = 0;
    const msg = (
      conversationId: string,
      senderId: string,
      agoMs: number,
      m: Partial<Pick<MessageRecord, 'text' | 'productId' | 'orderId' | 'attachmentIds'>>,
    ) => {
      const id = `msg_fx_${++n}`;
      const text = m.text ?? null;
      db.messages[id] = {
        id,
        conversationId,
        senderId,
        clientMessageId: null,
        text,
        attachmentIds: m.attachmentIds ?? [],
        productId: m.productId ?? null,
        orderId: m.orderId ?? null,
        removed: false,
        flag: flagOf(text),
        createdAt: now - agoMs,
      };
      const c = db.conversations[conversationId]!;
      c.updatedAt = Math.max(c.updatedAt, now - agoMs);
      return { id, at: now - agoMs };
    };
    const read = (conversationId: string, userId: string, at: number) => {
      db.conversations[conversationId]!.lastRead[userId] = at;
    };
    const H = 3_600_000;

    // Chidi ↔ Adaeze (Chidi wrote to her store) about his order; her photo is unread.
    conv('cnv_fx_adaeze', 'usr_chidi', 'usr_adaeze', {
      store: ['adaezeprints', 'usr_adaeze'],
      agoMs: 9 * H,
    });
    msg('cnv_fx_adaeze', 'usr_chidi', 9 * H, { orderId: 'ord_fx_c_waiting' });
    const m2 = msg('cnv_fx_adaeze', 'usr_chidi', 9 * H - 60_000, {
      text: 'Hi! The ZIP for the Bridal Party set says it’s damaged when I open it.',
    });
    const m3 = msg('cnv_fx_adaeze', 'usr_adaeze', 8 * H, {
      text: 'Sorry about that! Try opening it with the Files app. Here’s what it should look like:',
    });
    db.uploads.upl_fx_1 = {
      id: 'upl_fx_1',
      ownerId: 'usr_adaeze',
      contentType: 'image/jpeg',
      uri: 'https://picsum.photos/seed/nexa-chat-1/800/600',
      used: true,
    };
    msg('cnv_fx_adaeze', 'usr_adaeze', 8 * H - 30_000, { attachmentIds: ['upl_fx_1'] });
    read('cnv_fx_adaeze', 'usr_chidi', m3.at);
    read('cnv_fx_adaeze', 'usr_adaeze', m2.at);

    // Chidi ↔ Tunde (his store), all read.
    conv('cnv_fx_tunde', 'usr_chidi', 'usr_tunde', {
      store: ['studysmartabuja', 'usr_tunde'],
      agoMs: 3 * DAY,
    });
    msg('cnv_fx_tunde', 'usr_chidi', 3 * DAY, { productId: 'prd_014' });
    msg('cnv_fx_tunde', 'usr_chidi', 3 * DAY - 60_000, {
      text: 'Does the Post-UTME plan cover the 2026 syllabus?',
    });
    const t3 = msg('cnv_fx_tunde', 'usr_tunde', 3 * DAY - 2 * H, {
      text: 'Yes, updated in October. Good luck with your exams!',
    });
    read('cnv_fx_tunde', 'usr_chidi', t3.at);
    read('cnv_fx_tunde', 'usr_tunde', t3.at);

    // Chidi ↔ Ngozi: buyer to buyer, accepted.
    conv('cnv_fx_ngozi', 'usr_ngozi', 'usr_chidi', {
      request: { from: 'usr_ngozi', state: 'accepted' },
      agoMs: 2 * DAY,
    });
    msg('cnv_fx_ngozi', 'usr_ngozi', 2 * DAY, {
      text: 'Hi Chidi, did the Adire mockups work well for you?',
    });
    const g2 = msg('cnv_fx_ngozi', 'usr_chidi', 2 * DAY - H, {
      text: 'Yes, they’re great. The colours print really well.',
    });
    read('cnv_fx_ngozi', 'usr_chidi', g2.at);
    read('cnv_fx_ngozi', 'usr_ngozi', g2.at);

    // A message request to Chidi from someone new.
    conv('cnv_fx_request', 'usr_tolu', 'usr_chidi', {
      request: { from: 'usr_tolu', state: 'pending' },
      agoMs: 5 * H,
    });
    msg('cnv_fx_request', 'usr_tolu', 5 * H, {
      text: 'Hi Chidi, I saw your review. Are you selling your JAMB notes?',
    });

    // A scam-style request, flagged by the server.
    conv('cnv_fx_scam', 'usr_quickdeals', 'usr_chidi', {
      request: { from: 'usr_quickdeals', state: 'pending' },
      agoMs: 2 * H,
    });
    msg('cnv_fx_scam', 'usr_quickdeals', 2 * H, {
      text: 'Hello! Get the Ankara pack for half price. Send ₦2,000 to my account 0123456789 and I’ll WhatsApp you the files.',
    });

    // Adaeze ↔ Amaka: seller to seller, accepted.
    conv('cnv_fx_sellers', 'usr_amaka', 'usr_adaeze', {
      request: { from: 'usr_amaka', state: 'accepted' },
      agoMs: 4 * DAY,
    });
    msg('cnv_fx_sellers', 'usr_amaka', 4 * DAY, {
      text: 'Hi Adaeze! Would you like to do a bundle together for Detty December?',
    });
    const s2 = msg('cnv_fx_sellers', 'usr_adaeze', 4 * DAY - 3 * H, {
      text: 'I’d love that. Let’s talk next week.',
    });
    read('cnv_fx_sellers', 'usr_adaeze', s2.at);
    read('cnv_fx_sellers', 'usr_amaka', s2.at);
    db.seq = n + 1;
    return db;
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = this.fresh();
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock chat could not be saved'));
  }

  async reset() {
    this.db = this.fresh();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async me(authorization: string | undefined) {
    await this.ensureLoaded();
    return this.options.auth.resolveUser(authorization);
  }

  private blocked(a: string, b: string) {
    return !!this.db.blocks[`${a}:${b}`] || !!this.db.blocks[`${b}:${a}`];
  }

  private readReceipts(userId: string) {
    return this.db.settings[userId]?.readReceipts ?? true;
  }

  private otherOf(c: ConversationRecord, me: string) {
    return c.members[0] === me ? c.members[1] : c.members[0];
  }

  private messagesOf(conversationId: string) {
    return Object.values(this.db.messages)
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  private async person(userId: string) {
    const user = await this.options.auth.findUserById(userId);
    if (user) {
      return {
        displayName: user.displayName ?? 'Nexa Hub user',
        username: user.username,
        avatarUrl: user.avatarUrl,
      };
    }
    const guest = GUESTS[userId];
    return {
      displayName: guest?.displayName ?? 'Nexa Hub user',
      username: guest?.username ?? null,
      avatarUrl: null,
    };
  }

  private async participant(c: ConversationRecord, me: string): Promise<ChatParticipant> {
    const other = this.otherOf(c, me);
    const p = await this.person(other);
    const isStoreSide = c.storeOwnerId === other && c.storeSlug;
    const storeName = isStoreSide
      ? ((await this.options.stores.allStoreRecords()).find((s) => s.slug === c.storeSlug)?.name ??
        c.storeSlug!)
      : null;
    return {
      userId: other,
      displayName: p.displayName,
      username: p.username ?? null,
      avatarUrl: p.avatarUrl ?? null,
      store: isStoreSide ? { slug: c.storeSlug!, name: storeName! } : null,
    };
  }

  /** Message times only go forward within a chat (keeps order and "Seen" exact). */
  private stamp(conversationId: string) {
    const last = this.messagesOf(conversationId).at(-1)?.createdAt ?? 0;
    return Math.max(this.now(), last + 1);
  }

  private preview(m: MessageRecord) {
    if (m.removed) return 'Message removed';
    if (m.text) return m.text.length > 80 ? `${m.text.slice(0, 79)}…` : m.text;
    if (m.attachmentIds.length)
      return m.attachmentIds.length > 1 ? `${m.attachmentIds.length} photos` : 'Photo';
    if (m.productId)
      return `Product: ${productRecords.find((p) => p.id === m.productId)?.title ?? ''}`;
    if (m.orderId) return 'Order';
    return '';
  }

  private unread(c: ConversationRecord, me: string) {
    const since = c.lastRead[me] ?? 0;
    return this.messagesOf(c.id).filter(
      (m) => m.senderId !== me && !m.removed && m.createdAt > since,
    ).length;
  }

  private folderOf(c: ConversationRecord, me: string): 'chats' | 'requests' {
    return c.request?.state === 'pending' && c.request.from !== me ? 'requests' : 'chats';
  }

  /** What stops `me` from sending now, in plain words, or null. */
  private sendBlock(c: ConversationRecord, me: string): { code: string; message: string } | null {
    const other = this.otherOf(c, me);
    if (this.blocked(me, other)) {
      return { code: 'RECIPIENT_UNAVAILABLE', message: 'You can’t message this person.' };
    }
    if (c.request && c.request.from === me && c.request.state !== 'accepted') {
      const sent = this.messagesOf(c.id).filter((m) => m.senderId === me).length;
      if (c.request.state === 'declined' || sent >= REQUEST_MESSAGE_LIMIT) {
        return {
          code: 'REQUEST_LIMIT_REACHED',
          message: 'You can send more once they accept your message request.',
        };
      }
    }
    return null;
  }

  private async view(c: ConversationRecord, me: string): Promise<Conversation> {
    const msgs = this.messagesOf(c.id);
    const last = msgs.at(-1);
    const block = this.sendBlock(c, me);
    const pendingFromMe = c.request?.state !== 'accepted' && c.request?.from === me;
    return {
      id: c.id,
      other: await this.participant(c, me),
      folder: this.folderOf(c, me),
      request:
        c.request && c.request.state === 'pending'
          ? {
              fromMe: c.request.from === me,
              messagesLeft: pendingFromMe
                ? Math.max(0, REQUEST_MESSAGE_LIMIT - msgs.filter((m) => m.senderId === me).length)
                : null,
            }
          : null,
      lastMessage: last
        ? {
            preview: this.preview(last),
            fromMe: last.senderId === me,
            createdAt: this.iso(last.createdAt),
          }
        : null,
      unreadCount: this.unread(c, me),
      muted: !!c.muted[me],
      blockedByMe: !!this.db.blocks[`${me}:${this.otherOf(c, me)}`],
      canSend: !block,
      cannotSendReason: block?.message ?? null,
      updatedAt: this.iso(c.updatedAt),
    };
  }

  private async messageView(m: MessageRecord, me: string): Promise<ChatMessage> {
    const c = this.db.conversations[m.conversationId]!;
    const other = this.otherOf(c, me);
    const seen =
      m.senderId === me &&
      !m.removed &&
      c.request?.state !== 'pending' &&
      this.readReceipts(me) &&
      this.readReceipts(other) &&
      (c.lastRead[other] ?? 0) >= m.createdAt;
    let product: ChatMessage['product'] = null;
    if (m.productId && !m.removed) {
      const p = productRecords.find((x) => x.id === m.productId);
      if (p) {
        product = {
          productId: p.id,
          title: p.title,
          imageUrl: p.coverUrl,
          price: money(p.price?.amountKobo ?? 0),
          storeSlug: p.storeSlug,
          productSlug: p.slug,
        };
      }
    }
    let order: ChatMessage['order'] = null;
    if (m.orderId && !m.removed) {
      const facts = await this.options.orders?.refundFacts(m.orderId);
      if (facts) {
        order = {
          orderId: facts.id,
          title: facts.displayItem.title,
          imageUrl: facts.displayItem.imageUrl,
          status: facts.status,
          price: money(facts.priceKobo),
        };
      }
    }
    return {
      id: m.id,
      conversationId: m.conversationId,
      clientMessageId: m.senderId === me ? m.clientMessageId : null,
      fromMe: m.senderId === me,
      text: m.removed ? null : m.text,
      attachments: m.removed
        ? []
        : m.attachmentIds
            .map((id) => this.db.uploads[id])
            .filter((u): u is UploadRecord => !!u)
            .map((u) => ({
              id: u.id,
              url: u.uri ?? `${MOCK_UPLOAD_ORIGIN}/chat/${u.id}`,
              contentType: u.contentType,
            })),
      product,
      order,
      status: m.removed ? 'removed' : seen ? 'seen' : 'sent',
      flag: m.flag && !m.removed ? { kind: m.flag, message: FLAGS[m.flag] } : null,
      createdAt: this.iso(m.createdAt),
    };
  }

  private async mine(authorization: string | undefined, id: string) {
    const { user, error } = await this.me(authorization);
    if (error) return { error };
    const c = this.db.conversations[id];
    const me = user.id;
    if (
      !c ||
      !c.members.includes(me) ||
      (c.request?.state === 'declined' && c.request.from !== me)
    ) {
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that chat.') };
    }
    return { c, me, user };
  }

  // ── Events (F9) ───────────────────────────────────────────────────────────

  private listeners: ((e: ChatEvent) => Promise<void> | void)[] = [];

  /** The notification worker subscribes (message_received, push only). */
  onMessage(listener: (e: ChatEvent) => Promise<void> | void) {
    this.listeners.push(listener);
  }

  private async notify(c: ConversationRecord, m: MessageRecord) {
    const to = this.otherOf(c, m.senderId);
    if (c.muted[to] || this.blocked(to, m.senderId)) return;
    const sender = await this.person(m.senderId);
    const since = c.lastRead[to] ?? 0;
    const count = this.messagesOf(c.id).filter(
      (x) => x.senderId === m.senderId && !x.removed && x.createdAt > since,
    ).length;
    for (const l of this.listeners) {
      await l({
        toUserId: to,
        conversationId: c.id,
        senderName: sender.displayName.split(' ')[0] ?? sender.displayName,
        preview: this.preview(m),
        count,
      });
    }
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  /** GET /v1/conversations (unpaginated here; the route paginates). */
  async list(
    authorization: string | undefined,
    folder: string | undefined,
  ): Promise<MockResult<Conversation[]>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const want = folder ?? 'chats';
    if (want !== 'chats' && want !== 'requests') {
      return err(400, 'VALIDATION_ERROR', 'folder must be chats or requests.');
    }
    const me = user.id;
    const rows = Object.values(this.db.conversations)
      .filter((c) => c.members.includes(me))
      .filter((c) => !c.hidden[me])
      .filter((c) => !(c.request?.state === 'declined' && c.request.from !== me))
      .filter((c) => !this.db.blocks[`${me}:${this.otherOf(c, me)}`])
      .filter((c) => this.messagesOf(c.id).length > 0)
      .filter((c) => this.folderOf(c, me) === want)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return ok(await Promise.all(rows.map((c) => this.view(c, me))));
  }

  /** POST /v1/conversations: open or create (one chat per pair). */
  async open(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<Conversation>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const me = user.id;
    const to = (body.to ?? {}) as { userId?: unknown; username?: unknown; storeSlug?: unknown };
    if (typeof to.username === 'string') {
      const u = await this.options.auth.findUserByUsername(to.username.toLowerCase());
      if (!u) return err(404, 'NOT_FOUND', 'We couldn’t find that person.');
      to.userId = u.id;
    }
    let other: string | null = null;
    let storeSlug: string | null = null;
    if (typeof to.storeSlug === 'string') {
      const store = (await this.options.stores.allStoreRecords()).find(
        (s) => s.slug === to.storeSlug,
      );
      if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
      other = store.ownerId;
      storeSlug = store.slug;
    } else if (typeof to.userId === 'string') {
      const exists = (await this.options.auth.findUserById(to.userId)) || GUESTS[to.userId];
      if (!exists) return err(404, 'NOT_FOUND', 'We couldn’t find that person.');
      other = to.userId;
    } else {
      return err(400, 'VALIDATION_ERROR', 'Choose a person or a store.');
    }
    if (other === me) return err(409, 'CANNOT_MESSAGE_SELF', 'You can’t message yourself.');
    if (this.blocked(me, other)) {
      return err(409, 'RECIPIENT_UNAVAILABLE', 'You can’t message this person.');
    }
    const existing = Object.values(this.db.conversations).find(
      (c) => c.members.includes(me) && c.members.includes(other),
    );
    if (existing) {
      existing.hidden[me] = false;
      // Writing to a store you already chat with: the store context sticks.
      if (storeSlug && !existing.storeSlug && !existing.request) {
        existing.storeSlug = storeSlug;
        existing.storeOwnerId = other;
      }
      await this.persist();
      return ok(await this.view(existing, me));
    }
    const today = Object.values(this.db.conversations).filter(
      (c) => c.members[0] === me && c.createdAt > this.now() - DAY,
    ).length;
    if (today >= NEW_CHATS_PER_DAY) {
      return err(
        429,
        'CHAT_RATE_LIMITED',
        'You’ve started a lot of chats today. Try again tomorrow.',
      );
    }
    const c: ConversationRecord = {
      id: this.id('cnv'),
      members: [me, other],
      storeSlug,
      storeOwnerId: storeSlug ? other : null,
      // Buyer → store goes straight to the seller's chats; any other first contact is a request.
      request: storeSlug ? null : { from: me, state: 'pending' },
      muted: {},
      hidden: {},
      lastRead: {},
      createdAt: this.now(),
      updatedAt: this.now(),
    };
    this.db.conversations[c.id] = c;
    await this.persist();
    return ok(await this.view(c, me));
  }

  /** GET /v1/conversations/{id} */
  async get(authorization: string | undefined, id: string): Promise<MockResult<Conversation>> {
    const { c, me, error } = await this.mine(authorization, id);
    if (error) return error;
    return ok(await this.view(c, me));
  }

  /** PATCH /v1/conversations/{id} */
  async update(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<Conversation>> {
    const { c, me, error } = await this.mine(authorization, id);
    if (error) return error;
    if (typeof body.muted === 'boolean') c.muted[me] = body.muted;
    if (typeof body.hidden === 'boolean') c.hidden[me] = body.hidden;
    await this.persist();
    return ok(await this.view(c, me));
  }

  /** POST /v1/conversations/{id}/accept */
  async accept(authorization: string | undefined, id: string): Promise<MockResult<Conversation>> {
    const { c, me, error } = await this.mine(authorization, id);
    if (error) return error;
    if (!c.request || c.request.from === me || c.request.state !== 'pending') {
      return err(409, 'VALIDATION_ERROR', 'This isn’t a message request.');
    }
    c.request.state = 'accepted';
    await this.persist();
    return ok(await this.view(c, me));
  }

  /** POST /v1/conversations/{id}/decline */
  async decline(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    const { c, me, error } = await this.mine(authorization, id);
    if (error) return error;
    if (c.request && c.request.from !== me && c.request.state === 'pending') {
      c.request.state = 'declined';
      await this.persist();
    }
    return { status: 204, body: null };
  }

  /** POST /v1/conversations/{id}/read */
  async read(
    authorization: string | undefined,
    id: string,
    upToMessageId: unknown,
  ): Promise<MockResult<ChatUnreadCount>> {
    const { c, me, user, error } = await this.mine(authorization, id);
    if (error) return error;
    const m = typeof upToMessageId === 'string' ? this.db.messages[upToMessageId] : undefined;
    if (!m || m.conversationId !== c.id) return err(400, 'VALIDATION_ERROR', 'Unknown message.');
    c.lastRead[me] = Math.max(c.lastRead[me] ?? 0, m.createdAt);
    await this.persist();
    return this.unreadCount(undefined, user.id);
  }

  /** GET /v1/conversations/unread-count */
  async unreadCount(
    authorization: string | undefined,
    knownUserId?: string,
  ): Promise<MockResult<ChatUnreadCount>> {
    let me = knownUserId;
    if (!me) {
      const { user, error } = await this.me(authorization);
      if (error) return error;
      me = user.id;
    }
    const mineAll = Object.values(this.db.conversations)
      .filter((c) => c.members.includes(me))
      .filter((c) => !c.hidden[me] && !this.db.blocks[`${me}:${this.otherOf(c, me)}`])
      .filter((c) => !(c.request?.state === 'declined' && c.request.from !== me));
    return ok({
      chats: mineAll.filter((c) => this.folderOf(c, me) === 'chats' && this.unread(c, me) > 0)
        .length,
      requests: mineAll.filter((c) => this.folderOf(c, me) === 'requests').length,
    });
  }

  /** GET /v1/conversations/{id}/messages (newest first). */
  async messages(
    authorization: string | undefined,
    id: string,
    after: string | undefined,
  ): Promise<MockResult<ChatMessage[]>> {
    const { c, me, error } = await this.mine(authorization, id);
    if (error) return error;
    let list = this.messagesOf(c.id);
    if (after) {
      const pivot = this.db.messages[after];
      list = pivot
        ? list.filter(
            (m) =>
              m.createdAt > pivot.createdAt || (m.createdAt === pivot.createdAt && m.id > pivot.id),
          )
        : list;
    }
    const views = await Promise.all(list.reverse().map((m) => this.messageView(m, me)));
    return ok(views);
  }

  /** POST /v1/conversations/{id}/messages */
  async send(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<ChatMessage>> {
    const { c, me, error } = await this.mine(authorization, id);
    if (error) return error;
    const clientMessageId = typeof body.clientMessageId === 'string' ? body.clientMessageId : '';
    if (clientMessageId.length < 8 || clientMessageId.length > 64) {
      return err(400, 'VALIDATION_ERROR', 'Send a clientMessageId (8 to 64 characters).');
    }
    const again = Object.values(this.db.messages).find(
      (m) => m.senderId === me && m.clientMessageId === clientMessageId,
    );
    if (again) return ok(await this.messageView(again, me), 200);
    const block = this.sendBlock(c, me);
    if (block) return err(409, block.code, block.message);
    const recent = Object.values(this.db.messages).filter(
      (m) => m.senderId === me && m.createdAt > this.now() - MINUTE,
    ).length;
    if (recent >= MESSAGES_PER_MINUTE) {
      return err(
        429,
        'CHAT_RATE_LIMITED',
        'You’re sending messages too quickly. Try again in a little while.',
      );
    }
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length > CHAT_MESSAGE_MAX) {
      return err(400, 'MESSAGE_TOO_LONG', 'Messages can be up to 1,000 characters.');
    }
    const attachmentIds = Array.isArray(body.attachmentIds)
      ? (body.attachmentIds as unknown[])
      : [];
    if (attachmentIds.length > CHAT_PHOTOS_MAX) {
      return err(400, 'VALIDATION_ERROR', `Up to ${CHAT_PHOTOS_MAX} photos per message.`);
    }
    for (const a of attachmentIds) {
      const u = typeof a === 'string' ? this.db.uploads[a] : undefined;
      if (!u || u.ownerId !== me || u.used || !u.uri) {
        return err(400, 'VALIDATION_ERROR', 'One of the photos didn’t finish uploading.');
      }
    }
    const productId = typeof body.productId === 'string' ? body.productId : null;
    if (productId && !productRecords.some((p) => p.id === productId)) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that product.');
    }
    const orderId = typeof body.orderId === 'string' ? body.orderId : null;
    if (orderId) {
      const facts = await this.options.orders?.refundFacts(orderId);
      const sellerId = facts
        ? (await this.options.stores.allStoreRecords()).find(
            (s) => s.slug === facts.displayItem.store.slug,
          )?.ownerId
        : null;
      const pair = facts ? [facts.userId, sellerId] : [];
      if (!facts || !c.members.every((x) => pair.includes(x))) {
        return err(
          409,
          'ORDER_NOT_IN_CONVERSATION',
          'You can only share an order with its buyer or seller.',
        );
      }
    }
    if (!text && !attachmentIds.length && !productId && !orderId) {
      return err(400, 'VALIDATION_ERROR', 'Write a message or add a photo.');
    }
    const m: MessageRecord = {
      id: this.id('msg'),
      conversationId: c.id,
      senderId: me,
      clientMessageId,
      text: text || null,
      attachmentIds: attachmentIds as string[],
      productId,
      orderId,
      removed: false,
      flag: flagOf(text || null),
      createdAt: this.stamp(c.id),
    };
    this.db.messages[m.id] = m;
    for (const a of m.attachmentIds) this.db.uploads[a]!.used = true;
    // Writing back to a request accepts it.
    if (c.request?.state === 'pending' && c.request.from !== me) c.request.state = 'accepted';
    c.updatedAt = m.createdAt;
    c.lastRead[me] = m.createdAt;
    for (const member of c.members) c.hidden[member] = false;
    await this.persist();
    await this.notify(c, m);
    if (this.db.autoReply)
      await this.reply(
        c,
        this.otherOf(c, me),
        'Thanks for your message! I’ll get back to you shortly.',
      );
    return ok(await this.messageView(m, me), 201);
  }

  /** DELETE /v1/messages/{id} (unsend, within 15 minutes). */
  async unsend(authorization: string | undefined, id: string): Promise<MockResult<ChatMessage>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const m = this.db.messages[id];
    if (!m || m.senderId !== user.id)
      return err(404, 'NOT_FOUND', 'We couldn’t find that message.');
    if (!m.removed && this.now() - m.createdAt > CHAT_UNSEND_MINUTES * MINUTE) {
      return err(
        409,
        'UNSEND_WINDOW_PASSED',
        `Messages can be unsent within ${CHAT_UNSEND_MINUTES} minutes.`,
      );
    }
    m.removed = true;
    await this.persist();
    return ok(await this.messageView(m, user.id));
  }

  /** POST /v1/chat/uploads */
  async requestUpload(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<UploadTicket>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const contentType = typeof body.contentType === 'string' ? body.contentType : '';
    const sizeBytes = typeof body.sizeBytes === 'number' ? body.sizeBytes : NaN;
    if (!isAllowedImageType(contentType)) {
      return err(
        400,
        'ATTACHMENT_TYPE_NOT_ALLOWED',
        'Send a photo or screenshot (JPEG, PNG or WebP).',
      );
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return err(400, 'VALIDATION_ERROR', 'Send the file size.');
    }
    if (sizeBytes > EVIDENCE_MAX_BYTES) {
      return err(400, 'ATTACHMENT_TOO_LARGE', 'Each photo can be up to 10 MB.');
    }
    const id = this.id('upl');
    this.db.uploads[id] = { id, ownerId: user.id, contentType, uri: null, used: false };
    await this.persist();
    return ok(
      {
        uploadId: id,
        uploadUrl: `${MOCK_UPLOAD_ORIGIN}/chat/${id}?signature=mock`,
        method: 'PUT' as const,
        headers: { 'Content-Type': contentType },
        expiresAt: this.iso(this.now() + 15 * MINUTE),
        maxBytes: EVIDENCE_MAX_BYTES,
      },
      201,
    );
  }

  /** The mock storage received the PUT. */
  async receiveUpload(id: string, uri: string) {
    await this.ensureLoaded();
    const u = this.db.uploads[id];
    if (!u) return false;
    u.uri = uri;
    await this.persist();
    return true;
  }

  /** GET /v1/chat/settings */
  async getSettings(authorization: string | undefined): Promise<MockResult<ChatSettings>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    return ok({ readReceipts: this.readReceipts(user.id) });
  }

  /** PATCH /v1/chat/settings */
  async updateSettings(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<ChatSettings>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    if (typeof body.readReceipts === 'boolean') {
      this.db.settings[user.id] = { readReceipts: body.readReceipts };
      await this.persist();
    }
    return ok({ readReceipts: this.readReceipts(user.id) });
  }

  /** GET /v1/blocks */
  async listBlocks(authorization: string | undefined): Promise<MockResult<Block[]>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const mine = Object.entries(this.db.blocks)
      .filter(([k]) => k.startsWith(`${user.id}:`))
      .sort((a, b) => b[1] - a[1]);
    return ok(
      await Promise.all(
        mine.map(async ([k, at]) => {
          const userId = k.slice(user.id.length + 1);
          const p = await this.person(userId);
          return {
            userId,
            displayName: p.displayName,
            username: p.username ?? null,
            avatarUrl: p.avatarUrl ?? null,
            blockedAt: this.iso(at),
          };
        }),
      ),
    );
  }

  /** POST /v1/blocks */
  async block(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<Block>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const target = typeof body.userId === 'string' ? body.userId : '';
    if (!target || target === user.id)
      return err(400, 'VALIDATION_ERROR', 'Choose someone to block.');
    this.db.blocks[`${user.id}:${target}`] ??= this.now();
    await this.persist();
    const p = await this.person(target);
    return ok(
      {
        userId: target,
        displayName: p.displayName,
        username: p.username ?? null,
        avatarUrl: p.avatarUrl ?? null,
        blockedAt: this.iso(this.db.blocks[`${user.id}:${target}`]!),
      },
      201,
    );
  }

  /** DELETE /v1/blocks/{userId} */
  async unblock(authorization: string | undefined, userId: string): Promise<MockResult<null>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    delete this.db.blocks[`${user.id}:${userId}`];
    await this.persist();
    return { status: 204, body: null };
  }

  /** POST /v1/reports with a chat target. */
  async report(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<Report>> {
    const { user, error } = await this.me(authorization);
    if (error) return error;
    const target = (body.target ?? {}) as { type?: unknown; id?: unknown };
    const reason = typeof body.reason === 'string' ? body.reason : '';
    if (
      !['message', 'conversation', 'user'].includes(String(target.type)) ||
      typeof target.id !== 'string' ||
      !['spam', 'scam', 'harassment', 'inappropriate', 'other'].includes(reason)
    ) {
      return err(400, 'VALIDATION_ERROR', 'Choose what to report and why.');
    }
    const r: ReportRecord = {
      id: this.id('rpt'),
      reporterId: user.id,
      target: { type: target.type as ReportRecord['target']['type'], id: target.id },
      reason,
      detail: typeof body.detail === 'string' ? body.detail.slice(0, 500) : null,
      createdAt: this.now(),
    };
    this.db.reports.push(r);
    await this.persist();
    return ok(
      {
        id: r.id,
        productId: null,
        reason: reason as Report['reason'],
        status: 'received' as const,
        createdAt: this.iso(r.createdAt),
      },
      201,
    );
  }

  // ── Dev settings tools ────────────────────────────────────────────────────

  private async reply(c: ConversationRecord, from: string, text: string) {
    const m: MessageRecord = {
      id: this.id('msg'),
      conversationId: c.id,
      senderId: from,
      clientMessageId: null,
      text,
      attachmentIds: [],
      productId: null,
      orderId: null,
      removed: false,
      flag: flagOf(text),
      createdAt: this.stamp(c.id),
    };
    this.db.messages[m.id] = m;
    if (c.request?.state === 'pending' && c.request.from !== from) c.request.state = 'accepted';
    c.updatedAt = m.createdAt;
    c.lastRead[from] = m.createdAt;
    for (const member of c.members) c.hidden[member] = false;
    await this.persist();
    await this.notify(c, m);
    return m.id;
  }

  /** Dev: the other person in a chat writes back. */
  async simulateReply(conversationId: string, toUserId: string, text = 'Sounds good, thanks!') {
    await this.ensureLoaded();
    const c = this.db.conversations[conversationId];
    if (!c || !c.members.includes(toUserId)) return null;
    return this.reply(c, this.otherOf(c, toUserId), text);
  }

  /** Dev: someone writes to `toUserId` (a new request if they never talked). */
  async receiveFrom(fromUserId: string, toUserId: string, text: string) {
    await this.ensureLoaded();
    let c = Object.values(this.db.conversations).find(
      (x) => x.members.includes(fromUserId) && x.members.includes(toUserId),
    );
    if (!c) {
      c = {
        id: this.id('cnv'),
        members: [fromUserId, toUserId],
        storeSlug: null,
        storeOwnerId: null,
        request: { from: fromUserId, state: 'pending' },
        muted: {},
        hidden: {},
        lastRead: {},
        createdAt: this.now(),
        updatedAt: this.now(),
      };
      this.db.conversations[c.id] = c;
    }
    if (this.blocked(fromUserId, toUserId)) return null;
    await this.reply(c, fromUserId, text);
    return c.id;
  }

  async setAutoReply(on: boolean) {
    await this.ensureLoaded();
    this.db.autoReply = on;
    await this.persist();
  }

  async autoReply() {
    await this.ensureLoaded();
    return this.db.autoReply;
  }

  /** Dev/tests: make a message older (to test the unsend window). */
  async ageMessage(id: string, ms: number) {
    await this.ensureLoaded();
    const m = this.db.messages[id];
    if (m) m.createdAt -= ms;
  }

  /** Admin (F12 Part B): every chat report, oldest first. */
  async allReports() {
    await this.ensureLoaded();
    return this.db.reports.map((r) => ({ ...r, target: { ...r.target } }));
  }

  /** Admin (F12 Part B): one message as reported (text only), or null. */
  async messageForAdmin(id: string) {
    await this.ensureLoaded();
    const m = this.db.messages[id];
    if (!m) return null;
    return { id: m.id, senderId: m.senderId, text: m.text, createdAt: m.createdAt };
  }

  /** Admin (F12 Part B): who a report is about (message sender, or the other person). */
  async reportedUserId(
    reporterId: string,
    target: { type: 'message' | 'conversation' | 'user'; id: string },
  ) {
    await this.ensureLoaded();
    if (target.type === 'user') return target.id;
    if (target.type === 'message') return this.db.messages[target.id]?.senderId ?? null;
    return this.db.conversations[target.id]?.members.find((m) => m !== reporterId) ?? null;
  }

  async reportsOf(userId: string) {
    await this.ensureLoaded();
    return this.db.reports.filter((r) => r.reporterId === userId);
  }

  /** People you can be messaged by in Dev ("Receive a message from…"). */
  static guests() {
    return Object.entries(GUESTS).map(([id, g]) => ({ id, ...g }));
  }
}
