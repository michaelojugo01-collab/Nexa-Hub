import type { Onboarding, Tip } from '@nexa/api-contract';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { isSeller } from '@/features/profile/is-seller';
import { useOnboarding } from '@/features/onboarding/use-onboarding';
import { track } from '@/lib/analytics';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagByName } from '@/lib/flags';
import { audienceMatches, tipKey, type GuidanceWho } from '@/lib/guidance/rules';
import { useGuidance } from '@/lib/guidance/store';
import { useAuthStore } from '@/stores/auth-store';

import { useExplainers } from './use-explainers';

/**
 * A screen takes part in guidance: each focus is a new visit (one tip per visit). Returns
 * the visit id to trigger tips with, or null while the screen is in the background.
 */
export function useGuideScreen(screen: string) {
  const [visitId, setVisitId] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      const id = useGuidance.getState().startVisit(screen, Date.now());
      setVisitId(id);
      return () => {
        useGuidance.getState().endVisit(id);
        setVisitId(null);
      };
    }, [screen]),
  );
  return visitId;
}

/** How many times this person has opened the screen on this phone (for "second visit" tips). */
export function useScreenVisits(visitId: number | null, key: string) {
  useEffect(() => {
    if (visitId !== null) useGuidance.getState().countVisit(key);
  }, [visitId, key]);
  return useGuidance((s) => s.counts[key] ?? 0);
}

/** Tell guidance that this tip's trigger is met on this visit (or no longer is). */
export function useTipWhen(
  visitId: number | null,
  tipId: string,
  when: boolean,
  vars?: Record<string, string>,
) {
  const varsKey = JSON.stringify(vars ?? null);
  useEffect(() => {
    if (visitId === null) return;
    useGuidance.getState().trigger(tipId, visitId, when, vars);
    // vars is compared by value (varsKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitId, tipId, when, varsKey]);
}

/** Who this person is, for tip audiences: from the server's roles and onboarding state. */
export function guidanceWho(onboarding: Onboarding | undefined, seller: boolean): GuidanceWho {
  const isNew =
    !!onboarding &&
    ((!!onboarding.checklist && !onboarding.checklist.complete) || onboarding.welcome.show);
  return { seller, isNew };
}

/** The tips (server data), and the dismissals known here: the server's plus this phone's. */
export function useTipsData() {
  const tips = useExplainers().data?.tips;
  const onboarding = useOnboarding().data;
  const local = useGuidance((s) => s.localDismissed);
  const seller = useAuthStore((s) => isSeller(s.user));
  const flagOn = useFlagByName();
  const dismissed = new Set<string>([...(onboarding?.dismissed ?? []), ...Object.keys(local)]);
  return { tips, onboarding, dismissed, who: guidanceWho(onboarding, seller), flagOn };
}

/**
 * Dismissed = never again: hidden at once, cached on the phone, and saved on the server so
 * a new phone or a reinstall doesn't repeat it.
 */
export function dismissTip(tipId: string) {
  const key = tipKey({ id: tipId });
  const g = useGuidance.getState();
  track('tip_dismissed', { tipId });
  g.dismissLocal(key);
  if (g.active?.tipId === tipId) g.clearActive();
  queryClient.setQueryData<Onboarding>(queryKeys.onboarding, (o) =>
    o && !o.dismissed.includes(key) ? { ...o, dismissed: [...o.dismissed, key] } : o,
  );
  void api
    .updateOnboarding({ dismiss: [key] })
    .then((o) => queryClient.setQueryData(queryKeys.onboarding, o))
    .catch(() => {
      // Kept on the phone; the server hears about it next time.
    });
}

/** Help → Replay tips: every tip may show again (server and phone). */
export async function replayTips(tips: readonly Tip[]) {
  const keys = tips.map((t) => tipKey(t));
  useGuidance.getState().restoreLocal(keys);
  useGuidance.getState().resetSession();
  const o = await api.updateOnboarding({ restore: keys });
  queryClient.setQueryData(queryKeys.onboarding, o);
}

/** A dot tip (e.g. the Messages tab): shown until dismissed, if it's for this person. */
export function useDotTip(tipId: string) {
  const { tips, onboarding, dismissed, who, flagOn } = useTipsData();
  const tip = tips?.find((t) => t.id === tipId && t.kind === 'dot');
  const show =
    !!tip &&
    !!onboarding &&
    !dismissed.has(tipKey(tip)) &&
    audienceMatches(tip, who) &&
    (!tip.flag || flagOn(tip.flag));
  return { show, text: tip?.text ?? '', dismiss: () => dismissTip(tipId) };
}
