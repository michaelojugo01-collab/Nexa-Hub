import type { Tip } from '@nexa/api-contract';

/**
 * The guidance rules (onboarding Phase 4), as one pure function so every rule has a test.
 * Tips are data from the server (GET /v1/explainers); screens only say "this tip's trigger is
 * met here". These rules decide whether it may show now.
 */
export const GUIDANCE_LIMITS = {
  /** At most two tips per app session (dots don't count). */
  perSession: 2,
  /** A quiet gap after a tip before the next. */
  cooldownMs: 60_000,
  /** A tip waits for the screen to settle (after the entrance animation). */
  settleMs: 600,
} as const;

export type GuidanceWho = { seller: boolean; isNew: boolean };

export type GuidanceContext = {
  now: number;
  /** Server-side dismissals (`tip:<id>`), plus the phone's cache of them. */
  dismissed: ReadonlySet<string>;
  who: GuidanceWho;
  flagOn: (flag: string) => boolean;
  /** Tips (not dots) shown this session, and when the last one went. */
  sessionShown: number;
  lastShownAt: number | null;
  /** A tip already showed during this visit to the screen. */
  shownThisVisit: boolean;
  /** When this visit to the screen started (focus). */
  visitStartedAt: number;
  /** A sheet, toast, keyboard or modal is up: floating tips wait (inline ones live in the page). */
  covered: boolean;
  /** Sign-in, OTP, checkout, payment, verification or an upload: no tips of any kind. */
  blockedFlow: boolean;
  /** Floating tips need their element measured on screen. */
  targetReady: boolean;
};

export type WhyNot =
  | 'dismissed'
  | 'audience'
  | 'flag_off'
  | 'blocked'
  | 'covered'
  | 'settling'
  | 'visit_used'
  | 'session_full'
  | 'cooldown'
  | 'no_target';

export const tipKey = (tip: Pick<Tip, 'id'>) => `tip:${tip.id}`;

/** Floating tips (tooltip, spotlight) sit over the screen; inline and dot live in the page. */
export const isFloating = (tip: Pick<Tip, 'kind'>) =>
  tip.kind === 'tooltip' || tip.kind === 'spotlight';

/** Every audience in the list must match ("all" always does). */
export function audienceMatches(tip: Pick<Tip, 'audience'>, who: GuidanceWho) {
  return tip.audience.every((a) => {
    if (a === 'all') return true;
    if (a === 'seller') return who.seller;
    if (a === 'buyer') return !who.seller;
    return who.isNew;
  });
}

/** Null when the tip may show now; otherwise the first rule that holds it back. */
export function whyNot(tip: Tip, ctx: GuidanceContext): WhyNot | null {
  if (ctx.dismissed.has(tipKey(tip))) return 'dismissed';
  if (!audienceMatches(tip, ctx.who)) return 'audience';
  if (tip.flag && !ctx.flagOn(tip.flag)) return 'flag_off';
  // A dot is passive: no budget, no settling, never over anything.
  if (tip.kind === 'dot') return null;
  if (ctx.blockedFlow) return 'blocked';
  if (isFloating(tip) && ctx.covered) return 'covered';
  if (ctx.now - ctx.visitStartedAt < GUIDANCE_LIMITS.settleMs) return 'settling';
  if (ctx.shownThisVisit) return 'visit_used';
  if (ctx.sessionShown >= GUIDANCE_LIMITS.perSession) return 'session_full';
  if (ctx.lastShownAt !== null && ctx.now - ctx.lastShownAt < GUIDANCE_LIMITS.cooldownMs) {
    return 'cooldown';
  }
  if (isFloating(tip) && !ctx.targetReady) return 'no_target';
  return null;
}

/** Spotlight first (the two critical moments), then the server's order. */
export function byPriority(a: Tip, b: Tip, order: readonly string[]) {
  const rank = (t: Tip) => (t.kind === 'spotlight' ? 0 : 1);
  return rank(a) - rank(b) || order.indexOf(a.id) - order.indexOf(b.id);
}

/** Blocked flows: never a tip during sign-in, OTP, checkout, payment, verification or uploads. */
const BLOCKED_PATHS = [
  /^\/(welcome|phone|verify|accept-terms|email-sign-in)\b/,
  /^\/(intent|username|interests)\b/,
  /^\/checkout\b/,
  /^\/orders\/[^/]+\/status\b/,
  /^\/seller\/verification\b/,
];

export function isBlockedPath(pathname: string) {
  return BLOCKED_PATHS.some((r) => r.test(pathname));
}

export type PickInput = {
  tips: readonly Tip[];
  /** Tip ids whose trigger the screen says is met. */
  triggered: readonly string[];
  ctxFor: (tip: Tip) => GuidanceContext;
};

/** The one tip to show now, if any: triggered, allowed, highest priority. */
export function pickTip({ tips, triggered, ctxFor }: PickInput): Tip | null {
  const order = tips.map((t) => t.id);
  const candidates = tips
    .filter((t) => t.kind !== 'dot' && triggered.includes(t.id))
    .sort((a, b) => byPriority(a, b, order));
  return candidates.find((t) => whyNot(t, ctxFor(t)) === null) ?? null;
}

/** Fills {name} placeholders with the screen's own server data; unknown ones are left out. */
export function fillTipText(text: string, vars: Record<string, string> | undefined) {
  return text
    .replace(/\{(\w+)\}/g, (_, k: string) => vars?.[k] ?? '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
