import type { Tip } from '@nexa/api-contract';

import {
  GUIDANCE_LIMITS,
  audienceMatches,
  fillTipText,
  isBlockedPath,
  pickTip,
  whyNot,
  type GuidanceContext,
} from '../rules';

const tip = (over: Partial<Tip> = {}): Tip => ({
  id: 'search-filters',
  screen: 'search',
  target: 'search-filters',
  trigger: 'results_10',
  kind: 'tooltip',
  audience: ['all'],
  flag: null,
  text: 'Narrow it down.',
  ...over,
});

const NOW = 1_000_000;
const ctx = (over: Partial<GuidanceContext> = {}): GuidanceContext => ({
  now: NOW,
  dismissed: new Set(),
  who: { seller: false, isNew: true },
  flagOn: () => false,
  sessionShown: 0,
  lastShownAt: null,
  shownThisVisit: false,
  visitStartedAt: NOW - 1000,
  covered: false,
  blockedFlow: false,
  targetReady: true,
  ...over,
});

describe('guidance rules', () => {
  it('shows an allowed tip', () => {
    expect(whyNot(tip(), ctx())).toBeNull();
  });

  it('dismissed means never again', () => {
    expect(whyNot(tip(), ctx({ dismissed: new Set(['tip:search-filters']) }))).toBe('dismissed');
  });

  it('at most one tip per screen visit and two per session', () => {
    expect(whyNot(tip(), ctx({ shownThisVisit: true }))).toBe('visit_used');
    expect(whyNot(tip(), ctx({ sessionShown: GUIDANCE_LIMITS.perSession }))).toBe('session_full');
  });

  it('a cooldown between tips', () => {
    expect(whyNot(tip(), ctx({ sessionShown: 1, lastShownAt: NOW - 10_000 }))).toBe('cooldown');
    expect(
      whyNot(tip(), ctx({ sessionShown: 1, lastShownAt: NOW - GUIDANCE_LIMITS.cooldownMs })),
    ).toBeNull();
  });

  it('waits for the screen to settle', () => {
    expect(whyNot(tip(), ctx({ visitStartedAt: NOW - 100 }))).toBe('settling');
  });

  it('never over a sheet, toast, keyboard or modal; inline cards are in the page', () => {
    expect(whyNot(tip(), ctx({ covered: true }))).toBe('covered');
    expect(whyNot(tip({ kind: 'spotlight' }), ctx({ covered: true }))).toBe('covered');
    expect(whyNot(tip({ kind: 'inline' }), ctx({ covered: true }))).toBeNull();
  });

  it('never in blocked flows, whatever the kind', () => {
    for (const kind of ['tooltip', 'spotlight', 'inline'] as const) {
      expect(whyNot(tip({ kind }), ctx({ blockedFlow: true }))).toBe('blocked');
    }
    for (const path of [
      '/phone',
      '/verify',
      '/intent',
      '/checkout/return',
      '/orders/o1/status',
      '/seller/verification/tier1',
    ]) {
      expect(isBlockedPath(path)).toBe(true);
    }
    for (const path of ['/', '/store', '/seller/earnings', '/orders/o1', '/search']) {
      expect(isBlockedPath(path)).toBe(false);
    }
  });

  it('floating tips need their element on screen', () => {
    expect(whyNot(tip(), ctx({ targetReady: false }))).toBe('no_target');
    expect(whyNot(tip({ kind: 'inline' }), ctx({ targetReady: false }))).toBeNull();
  });

  it('audience and flags', () => {
    expect(
      audienceMatches(tip({ audience: ['seller', 'new'] }), { seller: true, isNew: true }),
    ).toBe(true);
    expect(
      audienceMatches(tip({ audience: ['seller', 'new'] }), { seller: true, isNew: false }),
    ).toBe(false);
    expect(audienceMatches(tip({ audience: ['buyer'] }), { seller: true, isNew: true })).toBe(
      false,
    );
    expect(whyNot(tip({ flag: 'tips' }), ctx())).toBe('flag_off');
    expect(whyNot(tip({ flag: 'tips' }), ctx({ flagOn: () => true }))).toBeNull();
  });

  it('dots are passive: no budget, never blocked by a sheet', () => {
    expect(
      whyNot(tip({ kind: 'dot' }), ctx({ sessionShown: 9, covered: true, shownThisVisit: true })),
    ).toBeNull();
    expect(whyNot(tip({ kind: 'dot' }), ctx({ dismissed: new Set(['tip:search-filters']) }))).toBe(
      'dismissed',
    );
  });

  it('picks spotlight first, then the server’s order, and never a dot', () => {
    const tips = [
      tip({ id: 'a' }),
      tip({ id: 'b', kind: 'spotlight' }),
      tip({ id: 'c', kind: 'dot' }),
    ];
    expect(pickTip({ tips, triggered: ['a', 'b', 'c'], ctxFor: () => ctx() })?.id).toBe('b');
    expect(pickTip({ tips, triggered: ['a', 'c'], ctxFor: () => ctx() })?.id).toBe('a');
    expect(pickTip({ tips, triggered: ['c'], ctxFor: () => ctx() })).toBeNull();
  });

  it('fills {date} from the screen’s own server data', () => {
    expect(fillTipText('Available on {date}. Tap.', { date: '14 December' })).toBe(
      'Available on 14 December. Tap.',
    );
    expect(fillTipText('Available on {date}.', undefined)).toBe('Available on .');
  });
});
