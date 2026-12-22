import { isApiError, type PostAccess } from '@nexa/api-contract';
import { router } from 'expo-router';

import { promptSignUp } from '@/features/guest/sign-up-prompt';

import { copy } from './copy';

export type PostAction = NonNullable<PostAccess['action']>;

const ACTIONS: readonly PostAction[] = ['join', 'follow', 'rejoin', 'pay_now', 'sign_in'];

export function isPostAction(value: unknown): value is PostAction {
  return (ACTIONS as readonly unknown[]).includes(value);
}

/** The words on the one-tap way past a lock (the action itself is the server's). */
export function postActionLabel(action: PostAction) {
  return copy.fanPosts.action[action];
}

/**
 * Does the server's action. Joining, re-joining, following and paying all happen on the
 * creator's page (tiers, Follow, the Pay now banner); signing in comes back here after.
 */
export function runPostAction(action: PostAction, storeSlug: string, returnTo: string) {
  if (action === 'sign_in') {
    promptSignUp('follow', returnTo);
    return;
  }
  router.push({ pathname: '/store/[slug]', params: { slug: storeSlug } });
}

/** A lock the server sent as an error on GET /v1/posts/{id} (403 with the reason). */
export type PostLockError = {
  code: string;
  message: string;
  action: PostAction | null;
  storeSlug: string | null;
  unlocksAt: string | null;
};

const LOCK_CODES = ['NOT_A_MEMBER', 'TIER_TOO_LOW', 'CONTENT_LOCKED_UNTIL', 'SUBSCRIPTION_LAPSED'];

export function postLockOf(error: unknown): PostLockError | null {
  if (!isApiError(error) || error.status !== 403 || !LOCK_CODES.includes(error.code)) return null;
  const d = error.details ?? {};
  return {
    code: error.code,
    message: error.message,
    action: isPostAction(d.action) ? d.action : null,
    storeSlug: typeof d.storeSlug === 'string' ? d.storeSlug : null,
    unlocksAt: typeof d.unlocksAt === 'string' ? d.unlocksAt : null,
  };
}

export function lockTitle(lock: PostLockError) {
  switch (lock.code) {
    case 'SUBSCRIPTION_LAPSED':
      return copy.fanPosts.lapsedTitle;
    case 'CONTENT_LOCKED_UNTIL':
      return copy.fanPosts.dripTitle;
    default:
      if (lock.action === 'follow') return copy.fanPosts.followersTitle;
      if (lock.action === 'sign_in') return copy.fanPosts.signInTitle;
      return copy.fanPosts.lockedTitle;
  }
}
