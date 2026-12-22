import { describe, expect, it } from 'vitest';

import { ApiError, createAdminClient, createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { DAY_MS } from '../memberships/rules';

/**
 * R3 Part B in the mock server: posts (visibility, drip at read time, teasers), attachments
 * (view only, asked on every open, dead after lapse), broadcast (one-way, members with
 * access including grace, unread and mark read), Home "From creators you support", and
 * reports on posts and broadcast messages reaching the admin queue.
 */
const CHIDI = '+2348055550000'; // Standard with Adaeze, past due (in grace)
const ADAEZE = '+2348031234567'; // the creator
const AMAKA = '+2348077770000'; // no membership, follows nobody here
const NGOZI = '+2348044440000'; // Supporter with Adaeze, lapsed
const TUNDE = '+2348066660000'; // VIP with Adaeze, cancelled with time left

const SUPPORTER = 'tier_fx_ad_1';
const STANDARD = 'tier_fx_ad_2';
const VIP = 'tier_fx_ad_3';

const PUBLIC_POST = 'post_fx_ad_1';
const FOLLOWERS_POST = 'post_fx_ad_2';
const SUPPORTER_POST = 'post_fx_ad_3';
const STANDARD_POST = 'post_fx_ad_4';
const VIP_POST = 'post_fx_ad_5';
const DRIP_30 = 'post_fx_ad_6';
const DRIP_120 = 'post_fx_ad_7';
const DRAFT = 'post_fx_ad_8';

function setup(on: string[] = ['memberships', 'broadcast']) {
  const flags = new Set(on);
  const backend = createMockBackend({
    flagOn: (f) => flags.has(f),
    orders: { transferConfirmMs: () => 0 },
  });
  const fetch = backend.fetch();
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  type Api = Awaited<ReturnType<typeof as>>;
  let n = 0;
  const key = () => `r3b-test-key-${(n++).toString().padStart(8, '0')}`;
  async function join(api: Api, tierId: string, priceKobo: number) {
    const r = await api.subscribeToTier(
      tierId,
      { expectedPrice: { amountKobo: priceKobo, currency: 'NGN' }, method: 'card' },
      key(),
    );
    const { paymentId } = await api.payOrder(r.order.id, 'card');
    await backend.orders.simulateCheckout(paymentId, 'card_success');
    return api.getMySubscription(r.subscription.id);
  }
  return { backend, flags, anon, as, key, join };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

async function admin(backend: ReturnType<typeof createMockBackend>, email: string) {
  let token: string | null = null;
  const client = createAdminClient({
    baseUrl: 'https://t',
    fetch: backend.fetch(),
    getToken: () => token,
    onSessionEnded: () => {},
  });
  const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
  token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
  return client;
}

describe('R3 posts: who sees what', () => {
  it('with memberships off there are no posts, no channels and no Home section', async () => {
    const { as, flags } = setup([]);
    const chidi = await as(CHIDI);
    expect(await code(chidi.listStorePosts('adaezeprints'))).toBe('MEMBERSHIPS_UNAVAILABLE');
    expect(await code(chidi.getPost(PUBLIC_POST))).toBe('MEMBERSHIPS_UNAVAILABLE');
    expect(await code(chidi.listMyChannels())).toBe('BROADCAST_DISABLED');
    const home = await chidi.getDiscoverHome();
    expect(home.sections.map((s) => s.type)).not.toContain('from_creators_you_support');
    flags.add('memberships');
    // Memberships on, broadcast off: posts work, channels don't.
    expect((await chidi.listStorePosts('adaezeprints')).data.length).toBeGreaterThan(0);
    expect(await code(chidi.listMyChannels())).toBe('BROADCAST_DISABLED');
  });

  it('a guest: public open; followers asks to sign in; members-only are teasers', async () => {
    const { anon } = setup();
    const page = await anon.listStorePosts('adaezeprints');
    const byId = new Map(page.data.map((p) => [p.id, p]));
    expect(byId.has(DRAFT)).toBe(false);
    expect(byId.get(PUBLIC_POST)!.access.state).toBe('unlocked');
    expect(byId.get(PUBLIC_POST)!.body).toContain('Thank you');
    expect(byId.get(FOLLOWERS_POST)!.access).toMatchObject({
      state: 'locked_sign_in',
      action: 'sign_in',
    });
    const teaser = byId.get(STANDARD_POST)!;
    expect(teaser.access).toMatchObject({ state: 'locked_tier', action: 'join' });
    expect(teaser.access.requiredTier?.id).toBe(STANDARD);
    expect(teaser.body).toBeNull();
    expect(teaser.attachments).toEqual([]);
    expect(teaser.title).toBe('Live session: printing on cotton');
    // Newest first.
    expect(page.data[0]!.id).toBe(VIP_POST);
  });

  it('a signed-in non-member: Follow for followers posts, Join for members-only', async () => {
    const { as } = setup();
    const amaka = await as(AMAKA);
    const byId = new Map((await amaka.listStorePosts('adaezeprints')).data.map((p) => [p.id, p]));
    expect(byId.get(FOLLOWERS_POST)!.access).toMatchObject({
      state: 'locked_followers',
      action: 'follow',
    });
    expect(byId.get(SUPPORTER_POST)!.access.message).toBe('Join Supporter to see this.');
    expect(await code(amaka.getPost(STANDARD_POST))).toBe('NOT_A_MEMBER');
    // Following opens the followers post (R3-12), nothing members-only.
    await amaka.followStore('str_adaeze');
    expect((await amaka.getPost(FOLLOWERS_POST)).body).toContain('indigo');
    expect(await code(amaka.getPost(SUPPORTER_POST))).toBe('NOT_A_MEMBER');
  });

  it('a member in grace: content stays open with a gentle Pay now line; higher tiers stay locked', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const standard = await chidi.getPost(STANDARD_POST);
    expect(standard.access.state).toBe('unlocked');
    expect(standard.access.action).toBe('pay_now');
    expect(standard.access.message).toMatch(/^Payment needed by /);
    expect(standard.attachments).toHaveLength(1);
    // Members see followers posts too (R3-12), and lower tiers.
    expect((await chidi.getPost(FOLLOWERS_POST)).access.state).toBe('unlocked');
    expect((await chidi.getPost(SUPPORTER_POST)).access.state).toBe('unlocked');
    expect(await code(chidi.getPost(VIP_POST))).toBe('TIER_TOO_LOW');
    const vip = (await chidi.listStorePosts('adaezeprints')).data.find((p) => p.id === VIP_POST)!;
    expect(vip.access).toMatchObject({
      state: 'locked_tier',
      message: 'Upgrade to VIP to see this.',
    });
  });

  it('the creator sees every post of their own', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    for (const p of (await adaeze.listStorePosts('adaezeprints')).data) {
      expect(p.access.state).toBe('unlocked');
    }
  });

  it('a lapsed member loses members-only posts and their files the moment grace ends', async () => {
    const { as, backend } = setup();
    const chidi = await as(CHIDI);
    const post = await chidi.getPost(STANDARD_POST);
    const access = await chidi.getPostAttachmentAccess(STANDARD_POST, post.attachments[0]!.id);
    expect(access.watermark).toBeNull(); // video: no stamp
    const content = backend.memberships.content!;
    expect((await content.verifySignedUrl(access.url)).ok).toBe(true);

    await backend.memberships.devEndGrace('sub_fx_chidi_ad');
    expect(await code(chidi.getPost(STANDARD_POST))).toBe('SUBSCRIPTION_LAPSED');
    expect(await code(chidi.getPostAttachmentAccess(STANDARD_POST, post.attachments[0]!.id))).toBe(
      'SUBSCRIPTION_LAPSED',
    );
    // The URL handed out a minute ago stops working too: nothing cached keeps access.
    const old = await content.verifySignedUrl(access.url);
    expect(old).toMatchObject({ ok: false, code: 'SUBSCRIPTION_LAPSED' });
    const teaser = (await chidi.listStorePosts('adaezeprints')).data.find(
      (p) => p.id === STANDARD_POST,
    )!;
    expect(teaser.access).toMatchObject({ state: 'locked_lapsed', action: 'rejoin' });
    expect(teaser.body).toBeNull();
    // Public posts stay open.
    expect((await chidi.getPost(PUBLIC_POST)).body).not.toBeNull();
  });

  it('Ngozi (lapsed) sees Re-join; signed URLs expire after 5 minutes', async () => {
    const { as, backend } = setup();
    const ngozi = await as(NGOZI);
    expect(await code(ngozi.getPost(SUPPORTER_POST))).toBe('SUBSCRIPTION_LAPSED');
    const chidi = await as(CHIDI);
    const pdf = await chidi.getPost(SUPPORTER_POST);
    const access = await chidi.getPostAttachmentAccess(SUPPORTER_POST, pdf.attachments[0]!.id);
    expect(access.watermark).toMatch(/·/);
    await backend.earnings.advanceDays(6 / (24 * 60));
    expect(await backend.memberships.content!.verifySignedUrl(access.url)).toMatchObject({
      ok: false,
      code: 'SIGNED_URL_EXPIRED',
    });
  });
});

describe('R3 drip: unlock = the member’s start + N days, at read time', () => {
  it('fixtures: Chidi’s 30-day part is open, the 120-day part is locked with the server’s date', async () => {
    const { as, backend } = setup();
    const chidi = await as(CHIDI);
    expect((await chidi.getPost(DRIP_30)).access.state).toBe('unlocked');
    const locked = (await chidi.listStorePosts('adaezeprints')).data.find(
      (p) => p.id === DRIP_120,
    )!;
    expect(locked.access.state).toBe('locked_drip');
    expect(locked.body).toBeNull();
    const sub = await backend.memberships.accessOf('usr_chidi', 'adaezeprints');
    expect(Date.parse(locked.access.unlocksAt!)).toBe(sub!.startedAt! + 120 * DAY_MS);
    expect(locked.access.message).toMatch(/^Unlocks on .+ \(in \d+ days\)\.$/);
    expect(await code(chidi.getPost(DRIP_120))).toBe('CONTENT_LOCKED_UNTIL');
    expect(locked.audienceLabel).toBe('All members · unlocks 120 days after joining');
  });

  it('a member who joins later sees a later unlock date; it opens on that date', async () => {
    const { as, join, backend } = setup();
    const amaka = await as(AMAKA);
    const joined = await join(amaka, SUPPORTER, 50_000);
    expect(joined.status).toBe('active');
    const first = (await amaka.listStorePosts('adaezeprints')).data.find((p) => p.id === DRIP_30)!;
    const start = (await backend.memberships.accessOf('usr_amaka', 'adaezeprints'))!.startedAt!;
    expect(Date.parse(first.access.unlocksAt!)).toBe(start + 30 * DAY_MS);

    await backend.earnings.advanceDays(5);
    const tolu = await as(TUNDE); // Tunde joined 18 days ago: his date is earlier than Amaka's
    const his = (await tolu.listStorePosts('adaezeprints')).data.find((p) => p.id === DRIP_30)!;
    expect(Date.parse(his.access.unlocksAt!)).toBeLessThan(Date.parse(first.access.unlocksAt!));

    await backend.earnings.advanceDays(25.1);
    expect((await amaka.getPost(DRIP_30)).access.state).toBe('unlocked');
  });

  it('re-joining after a lapse starts the drip again from the new start', async () => {
    const { as, join, backend } = setup();
    const ngozi = await as(NGOZI);
    await join(ngozi, SUPPORTER, 50_000);
    const start = (await backend.memberships.accessOf('usr_ngozi', 'adaezeprints'))!.startedAt!;
    const p = (await ngozi.listStorePosts('adaezeprints')).data.find((x) => x.id === DRIP_30)!;
    expect(Date.parse(p.access.unlocksAt!)).toBe(start + 30 * DAY_MS);
    expect((await ngozi.getPost(SUPPORTER_POST)).access.state).toBe('unlocked');
  });
});

describe('R3 posts: the creator', () => {
  it('drafts, validation, preview as each audience, publish notifies who can see it', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const draft = await adaeze.createPost({ title: 'Members’ Q&A', body: 'Ask me anything.' });
    expect(draft).toMatchObject({
      state: 'draft',
      visibility: 'public',
      audienceLabel: 'Everyone',
    });
    expect(await code(adaeze.updatePost(draft.id, { visibility: 'public', dripDays: 7 }))).toBe(
      'VALIDATION_ERROR',
    );
    expect(await code(adaeze.updatePost(draft.id, { dripDays: 400 }))).toBe('VALIDATION_ERROR');
    expect(
      await code(adaeze.updatePost(draft.id, { expectedVersion: draft.version + 5, title: 'x' })),
    ).toBe('VERSION_CONFLICT');
    const tiered = await adaeze.updatePost(draft.id, {
      visibility: 'tier',
      minTierId: STANDARD,
      dripDays: 7,
      expectedVersion: draft.version,
    });
    expect(tiered.audienceLabel).toBe('Standard and above · unlocks 7 days after joining');
    // Members-only without a tier = all members (the lowest live tier).
    const all = await adaeze.updatePost(draft.id, { visibility: 'tier', minTierId: null });
    expect(all.minTier?.id).toBe(SUPPORTER);
    expect(all.audienceLabel).toMatch(/^All members/);
    await adaeze.updatePost(draft.id, { minTierId: STANDARD });

    expect((await adaeze.previewPost(draft.id, { as: 'public' })).access.state).toBe('locked_tier');
    expect((await adaeze.previewPost(draft.id, { as: `tier:${SUPPORTER}` })).access.message).toBe(
      'Upgrade to Standard to see this.',
    );
    const early = await adaeze.previewPost(draft.id, { as: `tier:${VIP}`, memberDay: 2 });
    expect(early.access.state).toBe('locked_drip');
    expect(early.body).toBeNull();
    const later = await adaeze.previewPost(draft.id, { as: `tier:${VIP}`, memberDay: 7 });
    expect(later.access.state).toBe('unlocked');
    expect(later.body).toBe('Ask me anything.');

    // Fans never see drafts.
    const amaka = await as(AMAKA);
    expect(await code(amaka.getPost(draft.id))).toBe('NOT_FOUND');

    await adaeze.updatePost(draft.id, { dripDays: null });
    const published = await adaeze.publishPost(draft.id);
    expect(published.state).toBe('published');
    const chidi = await as(CHIDI);
    const inbox = await chidi.listNotifications();
    expect(inbox.data.find((x) => x.event === 'drop')).toMatchObject({
      title: 'New post from Adaeze Prints',
      // "Hide amounts" is on by default: the lock screen doesn't show what members get.
      body: 'Adaeze Prints posted something new.',
      target: { type: 'post', id: draft.id },
    });
    // Tunde (VIP, cancelled with time left) is told; Amaka (not a member) is not.
    const tunde = await as(TUNDE);
    expect((await tunde.listNotifications()).data.some((x) => x.event === 'drop')).toBe(true);
    const amakaInbox = await amaka.listNotifications();
    expect(amakaInbox.data.some((x) => x.event === 'drop')).toBe(false);
  });

  it('attachments: one signed upload each, type and size checked, publish waits until ready', async () => {
    const { as, backend } = setup();
    const adaeze = await as(ADAEZE);
    const post = await adaeze.createPost({ title: 'Print guide', visibility: 'tier' });
    expect(
      await code(
        adaeze.startPostAttachment(post.id, {
          kind: 'image',
          fileName: 'a.gif',
          contentType: 'image/gif',
          sizeBytes: 10,
        }),
      ),
    ).toBe('ATTACHMENT_TYPE_NOT_ALLOWED');
    expect(
      await code(
        adaeze.startPostAttachment(post.id, {
          kind: 'image',
          fileName: 'a.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 20 * 1024 * 1024,
        }),
      ),
    ).toBe('FILE_TOO_LARGE');
    const ticket = await adaeze.startPostAttachment(post.id, {
      kind: 'file',
      fileName: 'guide.pdf',
      contentType: 'application/pdf',
      sizeBytes: 1_000_000,
    });
    expect(ticket.attachment.status).toBe('uploading');
    expect(ticket.upload.method).toBe('PUT');
    expect(await code(adaeze.publishPost(post.id))).toBe('ATTACHMENTS_NOT_READY');
    await backend.memberships.content!.receiveAttachment(ticket.attachment.id);
    const mine = await adaeze.getMyPost(post.id);
    expect(mine.attachments[0]).toMatchObject({ status: 'ready', pageCount: 12 });
    expect((await adaeze.publishPost(post.id)).state).toBe('published');
    // The public post never carries a URL.
    const fan = await as(CHIDI);
    expect(JSON.stringify(await fan.getPost(post.id))).not.toContain('files.mock');
  });

  it('delete removes the post for everyone; a non-seller cannot post', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    await adaeze.deletePost(PUBLIC_POST);
    const chidi = await as(CHIDI);
    expect(await code(chidi.getPost(PUBLIC_POST))).toBe('NOT_FOUND');
    expect(await code(chidi.createPost({ title: 'x' }))).toBe('NOT_SELLER');
    expect((await adaeze.listMyPosts({ state: 'draft' })).data.map((p) => p.id)).toEqual([DRAFT]);
  });
});

describe('R3 Home: From creators you support', () => {
  it('shows posts from creators the fan has access to; teasers only for drip', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const section = (await chidi.getDiscoverHome()).sections.find(
      (s) => s.type === 'from_creators_you_support',
    );
    expect(section?.title).toBe('From creators you support');
    const items = section!.items as { id: string; access: { state: string } }[];
    expect(items.map((p) => p.id)).not.toContain(VIP_POST); // above Chidi's tier: not on Home
    expect(items.find((p) => p.id === DRIP_120)?.access.state).toBe('locked_drip');
    expect(items.some((p) => p.id === 'post_fx_ss_2')).toBe(true);
    const amaka = await as(AMAKA);
    expect((await amaka.getDiscoverHome()).sections.map((s) => s.type)).not.toContain(
      'from_creators_you_support',
    );
  });
});

describe('R3 broadcast: one-way channels', () => {
  it('the audience is members with access (grace included); the count is confirmed', async () => {
    const { as, key } = setup();
    const adaeze = await as(ADAEZE);
    const all = await adaeze.previewBroadcastAudience();
    // Adaeze: 8 active + Chidi and Musa in grace + Tunde cancelled with time left = 12.
    expect(all).toEqual({ recipients: 12, label: 'All 12 members' });
    const vip = await adaeze.previewBroadcastAudience({ minTierId: VIP });
    expect(vip.label).toBe(`${vip.recipients} members on VIP and above`);

    expect(
      await code(
        adaeze.sendBroadcast(
          { audience: { minTierId: null }, body: 'Hello', expectedRecipients: 3 },
          key(),
        ),
      ),
    ).toBe('RECIPIENTS_CHANGED');
    const k = key();
    const sent = await adaeze.sendBroadcast(
      {
        audience: { minTierId: null },
        body: 'Sale this weekend!',
        link: null,
        expectedRecipients: 12,
      },
      k,
    );
    expect(sent).toMatchObject({ recipients: 12, reads: 0, audienceLabel: 'All 12 members' });
    const again = await adaeze.sendBroadcast(
      { audience: { minTierId: null }, body: 'Sale this weekend!', expectedRecipients: 12 },
      k,
    );
    expect(again.id).toBe(sent.id);
    expect((await adaeze.listMyBroadcasts()).data[0]!.id).toBe(sent.id);

    // Chidi (in grace) got it; Ngozi (lapsed) did not.
    const chidi = await as(CHIDI);
    const msgs = await chidi.listChannelMessages('adaezeprints');
    expect(msgs.data.at(-1)!.body).toBe('Sale this weekend!');
    expect(msgs.readOnlyLine).toBe('Only Adaeze Prints can post here.');
    const ngozi = await as(NGOZI);
    expect((await ngozi.listMyChannels()).data).toEqual([]);
    expect(await code(ngozi.listChannelMessages('adaezeprints'))).toBe('SUBSCRIPTION_LAPSED');
    expect(
      (await chidi.listNotifications()).data.find((x) => x.event === 'broadcast'),
    ).toMatchObject({
      target: { type: 'channel', id: 'adaezeprints' },
    });
  });

  it('unread counts and mark read; reads never move backwards; read counts for the creator', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const channels = (await chidi.listMyChannels()).data;
    const ad = channels.find((c) => c.store.slug === 'adaezeprints')!;
    expect(ad.unread).toBe(1);
    expect(ad.lastMessage?.preview).toMatch(/^New patterns drop on Friday/);
    expect(channels.find((c) => c.store.slug === 'studysmartabuja')!.unread).toBe(1);
    const msgs = (await chidi.listChannelMessages('adaezeprints')).data;
    expect(msgs.map((m) => m.id)).toEqual(['bc_fx_ad_1', 'bc_fx_ad_2', 'bc_fx_ad_3']);
    expect(
      (await chidi.markChannelRead('adaezeprints', { lastReadMessageId: 'bc_fx_ad_3' })).unread,
    ).toBe(0);
    expect(
      (await chidi.markChannelRead('adaezeprints', { lastReadMessageId: 'bc_fx_ad_1' })).unread,
    ).toBe(0);
    const adaeze = await as(ADAEZE);
    const sent = (await adaeze.listMyBroadcasts()).data;
    expect(sent.find((b) => b.id === 'bc_fx_ad_3')!.reads).toBe(1);
    expect(sent.find((b) => b.id === 'bc_fx_ad_1')!.reads).toBe(1);
  });

  it('there is no way to reply: no write path on a channel', async () => {
    const { backend } = setup();
    const res = await backend.fetch()('https://t/v1/channels/adaezeprints/messages', {
      method: 'POST',
      body: JSON.stringify({ body: 'hi' }),
      headers: { 'Content-Type': 'application/json' },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('broadcast off: the creator gets BROADCAST_DISABLED', async () => {
    const { as, key } = setup(['memberships']);
    const adaeze = await as(ADAEZE);
    expect(await code(adaeze.previewBroadcastAudience())).toBe('BROADCAST_DISABLED');
    expect(
      await code(
        adaeze.sendBroadcast(
          { audience: { minTierId: null }, body: 'x', expectedRecipients: 1 },
          key(),
        ),
      ),
    ).toBe('BROADCAST_DISABLED');
  });
});

describe('R3 reports: posts and broadcast messages reach the moderation queue', () => {
  it('a report shows the content (masked); remove hides it from fans; the creator sees our note', async () => {
    const { as, backend } = setup();
    const chidi = await as(CHIDI);
    await chidi.createReport({ target: { type: 'post', id: STANDARD_POST }, reason: 'scam' });
    await chidi.createReport({
      target: { type: 'broadcast', id: 'bc_fx_ad_3' },
      reason: 'spam',
      detail: 'Call me on 0803 123 4567',
    });
    const bisi = await admin(backend, 'bisi@nexahub.ng');
    const queue = await bisi.listReports({});
    const post = queue.data.find((r) => r.target.id === STANDARD_POST)!;
    expect(post).toMatchObject({
      kind: 'membership',
      target: { type: 'post', label: 'Post from Adaeze Prints' },
    });
    expect(post.message?.body).toContain('Live session');
    expect(post.reportedUser?.userId).toBe('usr_adaeze');
    expect(post.can.remove_content).toBe(false); // support triages; moderators act
    const msg = queue.data.find((r) => r.target.id === 'bc_fx_ad_3')!;
    expect(msg.detail).toContain('[number hidden]');

    const kemi = await admin(backend, 'kemi@nexahub.ng');
    const view = (await kemi.listReports({})).data.find((r) => r.id === post.id)!;
    expect(view.can.remove_content).toBe(true);
    const done = await kemi.resolveReport(post.id, {
      action: 'remove_content',
      reason: 'Asks members to pay outside Nexa.',
      expectedVersion: view.version,
    });
    expect(done.status).toBe('actioned');
    expect(await code(chidi.getPost(STANDARD_POST))).toBe('NOT_FOUND');
    const adaeze = await as(ADAEZE);
    const mine = await adaeze.getMyPost(STANDARD_POST);
    expect(mine.removedNote).toMatch(/community rules/);
    expect(JSON.stringify(mine)).not.toContain('outside Nexa');

    const m = (await kemi.listReports({})).data.find((r) => r.id === msg.id)!;
    await kemi.resolveReport(msg.id, {
      action: 'remove_content',
      reason: 'Spam link in a broadcast message.',
      expectedVersion: m.version,
    });
    const msgs = (await chidi.listChannelMessages('adaezeprints')).data;
    expect(msgs.map((x) => x.id)).not.toContain('bc_fx_ad_3');
    expect(
      (await adaeze.listMyBroadcasts()).data.find((b) => b.id === 'bc_fx_ad_3')!.removedNote,
    ).not.toBeNull();
  });
});
