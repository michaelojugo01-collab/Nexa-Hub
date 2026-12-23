import { siteUrl } from '@nexa/config/site';
import type { PostAttachmentKind, PostVisibility } from '@nexa/api-contract';

import { DAY_MS } from './rules';

/** R3 Part B: posts, attachments, broadcasts and channel reads (server-side records). */

export type PostRecord = {
  id: string;
  storeSlug: string;
  state: 'draft' | 'published';
  title: string | null;
  body: string | null;
  attachmentIds: string[];
  visibility: PostVisibility;
  minTierId: string | null;
  dripDays: number | null;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  /** Set when Nexa removed it after a report (the server's words for the creator). */
  removedNote: string | null;
};

export type AttachmentRecord = {
  id: string;
  storeSlug: string;
  postId: string;
  kind: PostAttachmentKind;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  pageCount: number | null;
  durationSec: number | null;
  status: 'uploading' | 'processing' | 'ready' | 'failed';
  createdAt: number;
};

export type BroadcastRecord = {
  id: string;
  storeSlug: string;
  minTierId: string | null;
  audienceLabel: string;
  body: string;
  link: string | null;
  sentAt: number;
  /** Who it went to when it was sent (members with access, R3-13). Null until worked out. */
  recipientIds: string[] | null;
  removedNote: string | null;
};

export type ContentReport = {
  id: string;
  reporterId: string;
  target: { type: 'post' | 'broadcast'; id: string };
  reason: string;
  detail: string | null;
  createdAt: number;
};

export type PostsDb = {
  posts: Record<string, PostRecord>;
  attachments: Record<string, AttachmentRecord>;
  broadcasts: Record<string, BroadcastRecord>;
  /** `${userId}:${storeSlug}` → the newest message the fan has read (channel_reads). */
  reads: Record<string, string>;
  reports: ContentReport[];
  keys: Record<string, string>;
  seq: number;
};

export function postFixtures(now: number): PostsDb {
  const ago = (days: number) => now - days * DAY_MS;
  const posts: Record<string, PostRecord> = {};
  const attachments: Record<string, AttachmentRecord> = {};
  const post = (
    p: Omit<PostRecord, 'createdAt' | 'updatedAt' | 'version' | 'removedNote' | 'publishedAt'> & {
      days: number;
    },
  ) => {
    const { days, ...rest } = p;
    posts[p.id] = {
      ...rest,
      publishedAt: p.state === 'published' ? ago(days) : null,
      createdAt: ago(days + 0.2),
      updatedAt: ago(days),
      version: 1,
      removedNote: null,
    };
  };
  const file = (a: Omit<AttachmentRecord, 'status' | 'createdAt'>) => {
    attachments[a.id] = { ...a, status: 'ready', createdAt: now - 20 * DAY_MS };
  };

  // Adaeze Prints: every visibility, two drip posts and a draft.
  post({
    id: 'post_fx_ad_1',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'Welcome to my members’ corner',
    body: 'Thank you for being here. Every month I share new patterns, the stories behind them and a few things only members see first.',
    attachmentIds: [],
    visibility: 'public',
    minTierId: null,
    dripDays: null,
    days: 12,
  });
  post({
    id: 'post_fx_ad_2',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'Behind the scenes: the new Adire set',
    body: 'A peek at the indigo dye pots before the next drop. Followers see these first.',
    attachmentIds: ['att_fx_ad_2_img'],
    visibility: 'followers',
    minTierId: null,
    dripDays: null,
    days: 7,
  });
  file({
    id: 'att_fx_ad_2_img',
    storeSlug: 'adaezeprints',
    postId: 'post_fx_ad_2',
    kind: 'image',
    fileName: 'dye-pots.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 840_000,
    pageCount: null,
    durationSec: null,
  });
  post({
    id: 'post_fx_ad_3',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'December pattern pack',
    body: 'Six new seamless patterns for members. Open the PDF for the print guide.',
    attachmentIds: ['att_fx_ad_3_pdf'],
    visibility: 'tier',
    minTierId: 'tier_fx_ad_1',
    dripDays: null,
    days: 4,
  });
  file({
    id: 'att_fx_ad_3_pdf',
    storeSlug: 'adaezeprints',
    postId: 'post_fx_ad_3',
    kind: 'file',
    fileName: 'december-pattern-guide.pdf',
    contentType: 'application/pdf',
    sizeBytes: 2_400_000,
    pageCount: 12,
    durationSec: null,
  });
  post({
    id: 'post_fx_ad_4',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'Live session: printing on cotton',
    body: 'The recording from Saturday’s live session, with the questions you sent in.',
    attachmentIds: ['att_fx_ad_4_vid'],
    visibility: 'tier',
    minTierId: 'tier_fx_ad_2',
    dripDays: null,
    days: 2,
  });
  file({
    id: 'att_fx_ad_4_vid',
    storeSlug: 'adaezeprints',
    postId: 'post_fx_ad_4',
    kind: 'video',
    fileName: 'live-session.mp4',
    contentType: 'video/mp4',
    sizeBytes: 48_000_000,
    pageCount: null,
    durationSec: 10,
  });
  post({
    id: 'post_fx_ad_5',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'VIP: first look at the Lagos collection',
    body: 'Before anyone else: the full Lagos collection, with a voice note on how it came together.',
    attachmentIds: ['att_fx_ad_5_aud'],
    visibility: 'tier',
    minTierId: 'tier_fx_ad_3',
    dripDays: null,
    days: 1,
  });
  file({
    id: 'att_fx_ad_5_aud',
    storeSlug: 'adaezeprints',
    postId: 'post_fx_ad_5',
    kind: 'audio',
    fileName: 'voice-note.m4a',
    contentType: 'audio/mp4',
    sizeBytes: 1_200_000,
    pageCount: null,
    durationSec: 20,
  });
  post({
    id: 'post_fx_ad_6',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'Masterclass 1: choosing your colours',
    body: 'Part one of the members’ masterclass. A new part unlocks as you stay.',
    attachmentIds: [],
    visibility: 'tier',
    minTierId: 'tier_fx_ad_1',
    dripDays: 30,
    days: 20,
  });
  post({
    id: 'post_fx_ad_7',
    storeSlug: 'adaezeprints',
    state: 'published',
    title: 'Masterclass 2: repeating patterns',
    body: 'Part two: making a tile repeat without seams.',
    attachmentIds: [],
    visibility: 'tier',
    minTierId: 'tier_fx_ad_1',
    dripDays: 120,
    days: 15,
  });
  post({
    id: 'post_fx_ad_8',
    storeSlug: 'adaezeprints',
    state: 'draft',
    title: 'January plans',
    body: 'Ideas for the new year…',
    attachmentIds: [],
    visibility: 'tier',
    minTierId: 'tier_fx_ad_2',
    dripDays: null,
    days: 0.5,
  });

  // Study Smart (Tunde): one public post, one for members.
  post({
    id: 'post_fx_ss_1',
    storeSlug: 'studysmartabuja',
    state: 'published',
    title: 'How the study group works',
    body: 'Each week I post a walkthrough of one past question paper. Members get the notes.',
    attachmentIds: [],
    visibility: 'public',
    minTierId: null,
    dripDays: null,
    days: 9,
  });
  post({
    id: 'post_fx_ss_2',
    storeSlug: 'studysmartabuja',
    state: 'published',
    title: 'Week 3: Chemistry 2019, paper 2',
    body: 'Listen to the walkthrough, then try questions 4 to 9 on your own.',
    attachmentIds: ['att_fx_ss_2_aud'],
    visibility: 'tier',
    minTierId: 'tier_fx_ss_1',
    dripDays: null,
    days: 3,
  });
  file({
    id: 'att_fx_ss_2_aud',
    storeSlug: 'studysmartabuja',
    postId: 'post_fx_ss_2',
    kind: 'audio',
    fileName: 'chemistry-walkthrough.m4a',
    contentType: 'audio/mp4',
    sizeBytes: 3_100_000,
    pageCount: null,
    durationSec: 20,
  });

  const broadcasts: Record<string, BroadcastRecord> = {};
  const cast = (id: string, storeSlug: string, days: number, body: string, link?: string) => {
    broadcasts[id] = {
      id,
      storeSlug,
      minTierId: null,
      audienceLabel: 'All members',
      body,
      link: link ?? null,
      sentAt: ago(days),
      recipientIds: null,
      removedNote: null,
    };
  };
  cast(
    'bc_fx_ad_1',
    'adaezeprints',
    9,
    'Hello members! The December pattern pack lands next week.',
  );
  cast(
    'bc_fx_ad_2',
    'adaezeprints',
    5,
    'Live session on Saturday at 4pm. Bring your questions about printing on cotton.',
  );
  cast(
    'bc_fx_ad_3',
    'adaezeprints',
    0.8,
    'New patterns drop on Friday. Members get them a day early.',
    `${siteUrl}/adaezeprints`,
  );
  cast('bc_fx_ss_1', 'studysmartabuja', 2, 'This week’s walkthrough is up. Good luck on Monday!');

  return {
    posts,
    attachments,
    broadcasts,
    // Chidi has read Adaeze's first two messages (one unread) and none of Study Smart's.
    reads: { 'usr_chidi:adaezeprints': 'bc_fx_ad_2' },
    reports: [],
    keys: {},
    seq: 1,
  };
}
