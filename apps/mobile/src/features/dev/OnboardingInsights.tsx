import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components';
import type { FunnelStep, ReportEntry } from '@/lib/analytics';
import { useFunnelLog, type FunnelEntry } from '@/lib/events/funnel-log';
import { useGuidanceDebug, WHY_WORDS } from '@/lib/guidance/debug';
import { GUIDANCE_LIMITS } from '@/lib/guidance/rules';
import { useGuidance } from '@/lib/guidance/store';

const STEP_WORDS: Record<FunnelStep, string> = {
  welcome: 'Welcome',
  phone: 'Phone number',
  code: 'Code',
  terms: 'Terms and privacy',
  intent: 'What brings you',
  name: 'Name and username',
  interests: 'Interests',
  launch_pick: 'Launch: what you sell',
  launch_1: 'Launch step 1: store',
  launch_2: 'Launch step 2: first product',
  launch_3: 'Launch step 3: share',
};

const ENTRY_WORDS: Record<ReportEntry, string> = {
  order: 'from the order',
  library_menu: 'from the Library menu',
  other: 'from elsewhere',
};

/** One funnel event in words (ids only: the log holds no personal data). */
export function funnelWords(e: Pick<FunnelEntry, 'event' | 'props'>) {
  const p = e.props;
  switch (e.event) {
    case 'onboarding_step_viewed':
      return STEP_WORDS[p.step as FunnelStep] ?? String(p.step);
    case 'account_verified':
      return p.newAccount ? 'Account verified (new)' : 'Signed in';
    case 'onboarding_finished':
      return p.next === 'launch' ? 'Onboarding done → Launch' : 'Onboarding done → Home';
    case 'product_published':
      return p.inLaunch ? 'First product published (launch)' : 'Product published';
    case 'explainer_opened':
      return `Explainer opened: ${String(p.explainerId)}`;
    case 'tip_shown':
      return `Tip shown: ${String(p.tipId)}`;
    case 'tip_dismissed':
      return `Tip dismissed: ${String(p.tipId)}`;
    case 'report_problem_started':
      return `Report a problem opened ${ENTRY_WORDS[p.entry as ReportEntry] ?? ''}`.trim();
    case 'report_problem_sent':
      return `Report a problem sent ${ENTRY_WORDS[p.entry as ReportEntry] ?? ''}`.trim();
    default:
      return e.event;
  }
}

/** Seconds after the first event in the log, to time the targets by hand. */
export function sinceFirst(first: number, at: number) {
  return `+${((at - first) / 1000).toFixed(1)} s`;
}

/** Ticks once a second while shown (for the cooldown). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** The guidance engine's state now, and what it last thought on a screen. */
export function GuidanceQueue() {
  const sessionShown = useGuidance((s) => s.sessionShown);
  const lastShownAt = useGuidance((s) => s.lastShownAt);
  const blockers = useGuidance((s) => s.blockers);
  const disabled = useGuidance((s) => s.disabled);
  const last = useGuidanceDebug((s) => s.last);
  const now = useNow();
  const cooldownLeft =
    lastShownAt === null ? 0 : Math.max(0, GUIDANCE_LIMITS.cooldownMs - (now - lastShownAt));
  const blockerNames = Object.keys(blockers);

  return (
    <View className="gap-1 pt-3" testID="dev-guidance-queue">
      <Text className="text-xs font-display text-text-muted">Guidance queue</Text>
      <Text className="text-xs text-text" testID="dev-guidance-session">
        Tips this session: {sessionShown} of {GUIDANCE_LIMITS.perSession}
        {disabled ? ' · tips are off' : ''}
      </Text>
      <Text className="text-xs text-text" testID="dev-guidance-cooldown">
        {cooldownLeft > 0 ? `Cooldown: ${Math.ceil(cooldownLeft / 1000)} s left` : 'Cooldown: none'}
      </Text>
      <Text className="text-xs text-text" testID="dev-guidance-blockers">
        {blockerNames.length ? `Held back by: ${blockerNames.join(', ')}` : 'Nothing holding tips'}
      </Text>
      {last ? (
        <View className="gap-1 pt-1" testID="dev-guidance-last">
          <Text className="text-xs text-text-muted">
            Last screen with tips: {last.screen}
            {last.blockedFlow ? ' (blocked flow)' : ''}
          </Text>
          {last.tips.length ? (
            last.tips.map((t) => (
              <Text key={t.id} className="text-xs text-text" testID={`dev-guidance-tip-${t.id}`}>
                {t.id} ({t.kind}): {t.why === null ? 'Would show now' : WHY_WORDS[t.why]}
              </Text>
            ))
          ) : (
            <Text className="text-xs text-text-subtle" testID="dev-guidance-none">
              No tips waiting on that screen
            </Text>
          )}
        </View>
      ) : (
        <Text className="text-xs text-text-subtle" testID="dev-guidance-none">
          No tips waiting yet. Open a screen, then come back here.
        </Text>
      )}
    </View>
  );
}

/** The last onboarding events, with seconds since the first: time the targets on a phone. */
export function FunnelTimer() {
  const entries = useFunnelLog((s) => s.entries);
  const clear = useFunnelLog((s) => s.clear);
  const first = entries[0];
  return (
    <View className="gap-1 pt-3" testID="dev-funnel">
      <Text className="text-xs font-display text-text-muted">Funnel timer</Text>
      <Text className="text-xs text-text-muted">
        Clear, then go through sign-up or Launch your store. Times count from the first event. Kept
        on this phone in memory only.
      </Text>
      {first ? (
        entries.map((e) => (
          <View key={e.id} className="flex-row justify-between gap-3" testID={`dev-funnel-${e.id}`}>
            <Text className="flex-1 text-xs text-text">{funnelWords(e)}</Text>
            <Text className="text-xs text-text-muted">{sinceFirst(first.at, e.at)}</Text>
          </View>
        ))
      ) : (
        <Text className="text-xs text-text-subtle" testID="dev-funnel-empty">
          No onboarding events yet
        </Text>
      )}
      {first ? (
        <View className="flex-row pt-1">
          <Button
            label="Clear the timer"
            size="sm"
            variant="secondary"
            onPress={clear}
            testID="dev-funnel-clear"
          />
        </View>
      ) : null}
    </View>
  );
}
