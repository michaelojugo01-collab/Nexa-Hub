import type { ChecklistItemId, SellerChecklist } from '@nexa/api-contract';
import { formatKobo, spacing } from '@nexa/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Button, Card, IconButton, SelectionMark, Text } from '@/components';
import { useMotion } from '@/lib/motion/use-motion';
import { askForSaleAlerts } from '@/features/notifications/push-permission';
import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { isSeller } from '@/features/profile/is-seller';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';
import { useMyStore } from '@/features/stores/use-my-store';
import { cn } from '@/lib/cn';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { launchCopy } from './copy';
import { ProgressRing } from './ProgressRing';

const copy = launchCopy.checklist;
/** Items shown before "Show all steps": the next few to do. */
const NEXT_COUNT = 3;
const ROUTES: Partial<Record<ChecklistItemId, Href>> = {
  store: '/seller/launch',
  product: '/store',
  bank: '/seller/bank-account',
  verify: '/seller/verification',
  // R1 optional items (only while their flag is on).
  tips: '/seller/tips' as Href,
  pay_what_you_want: '/store',
  bundles: '/seller/bundles/new' as Href,
  // R2 optional item (only while `imports` is on).
  import_products: '/seller/imports/new' as Href,
  // R3 optional item (only while `memberships` is on).
  membership_tier: '/seller/memberships/tier' as Href,
  first_campaign: '/seller/campaigns' as Href,
  // R9 optional item (only while `services` is on).
  first_service: '/seller/products/new?q=service',
  // R15 optional item (only while `events` is on).
  first_event: '/seller/events' as Href,
  // R7 optional item (only while `studentMarketplace` is on).
  student_verify: '/account/student-verification' as Href,
  invite: '/account/refer',
};

function whyOf(item: SellerChecklist['items'][number]) {
  if (item.id === 'verify') {
    return item.limit
      ? copy.items.verify.why.replace('{limit}', formatKobo(item.limit.amountKobo))
      : copy.items.verify.whyNoLimit;
  }
  return copy.items[item.id].why;
}

/**
 * Seller setup checklist (onboarding Phase 3), at the top of Home and the Store tab. Every
 * item ticks itself from server state (GET /v1/me/onboarding `checklist`), never by tapping.
 * Each has one line of why and one button that goes straight there. The card shrinks when
 * all are done and is gone after the first payout (server). Dismissible; Profile brings it
 * back ("Show setup guide").
 */
export function SetupChecklist({
  className,
  testID = 'setup-checklist',
}: {
  className?: string;
  testID?: string;
}) {
  const onboarding = useOnboarding();
  const update = useUpdateOnboarding();
  const seller = useAuthStore((s) => isSeller(s.user));
  const myStore = useMyStore(seller);
  const [hidden, setHidden] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { refetch } = onboarding;

  // Back from doing a step: ask the server what is done now.
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const checklist = onboarding.data?.checklist;
  if (!checklist?.show || hidden) return null;

  const dismiss = () => {
    setHidden(true);
    update.mutate(
      { dismiss: ['card:checklist'] },
      {
        onSuccess: () => {
          // The server's answer (show: false) is in the cache now; drop the local hide so
          // "Show setup guide" in Profile can bring the card back.
          setHidden(false);
          toast.show(copy.hidden, 'info');
        },
        onError: (error) => {
          setHidden(false);
          toast.show(error.message, 'error');
        },
      },
    );
  };

  const open = (id: ChecklistItemId) => {
    if (id === 'alerts') {
      void askForSaleAlerts();
      return;
    }
    if (id === 'share' || id === 'first_sale') {
      if (myStore.data) setSharing(true);
      else router.push('/seller/launch');
      return;
    }
    const to = ROUTES[id];
    if (to) router.push(to);
  };

  const todo = checklist.items.filter((i) => !i.done);
  const shown = expanded ? checklist.items : todo.slice(0, NEXT_COUNT);

  return (
    <View className={cn('px-5', className)} testID={testID}>
      <Card flush className="overflow-hidden px-5 pt-4">
        <Sweep percent={checklist.progressPercent} />
        <View className="flex-row items-center gap-3 pb-2">
          <ProgressRing percent={checklist.progressPercent} testID={`${testID}-ring`} />
          <View className="flex-1 gap-0.5">
            <Text accessibilityRole="header" className="font-display text-heading text-text">
              {checklist.complete ? copy.completeTitle : copy.title}
            </Text>
            <Text
              className="text-body-sm text-text-muted"
              accessibilityLiveRegion="polite"
              testID={`${testID}-progress`}>
              {checklist.complete ? copy.completeBody : checklist.progressLabel}
            </Text>
            {checklist.leftLabel ? (
              <Text className="font-display text-label text-text" testID={`${testID}-left`}>
                {checklist.leftLabel}
              </Text>
            ) : null}
          </View>
          <IconButton
            icon="close"
            onPress={dismiss}
            accessibilityLabel={copy.dismiss}
            testID={`${testID}-dismiss`}
            className="-mr-3"
          />
        </View>

        {checklist.complete ? (
          <View className="pb-4" />
        ) : (
          <View className="pb-2">
            {shown.map((item, i) => {
              const words = copy.items[item.id];
              const actionable = !item.done && item.id !== 'account';
              return (
                <View
                  key={item.id}
                  className={`flex-row gap-3 py-3 ${i === shown.length - 1 ? '' : 'border-b border-border'}`}
                  testID={`${testID}-${item.id}`}>
                  <View className="pt-0.5">
                    <SelectionMark kind="checkbox" selected={item.done} />
                  </View>
                  <View className="flex-1 gap-1">
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Text className="text-base text-text">{words.title}</Text>
                    </View>
                    <Text className="text-sm text-text-muted">
                      {item.done ? copy.done : whyOf(item)}
                    </Text>
                    {actionable ? (
                      <View className="flex-row pt-1">
                        <Button
                          label={words.action}
                          size="sm"
                          variant="secondary"
                          onPress={() => open(item.id)}
                          testID={`${testID}-${item.id}-action`}
                        />
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
            <Button
              label={expanded ? copy.showLess : copy.showAll}
              variant="ghost"
              size="sm"
              onPress={() => setExpanded((e) => !e)}
              testID={`${testID}-toggle`}
            />
          </View>
        )}
      </Card>
      {myStore.data ? (
        <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={myStore.data} />
      ) : null}
    </View>
  );
}

/** One gentle chrome sweep across the card when the server's progress goes up. */
function Sweep({ percent }: { percent: number }) {
  const m = useMotion();
  const theme = useTheme();
  const previous = useRef(percent);
  const [width, setWidth] = useState(0);
  const x = useSharedValue(-1);

  useEffect(() => {
    const grew = percent > previous.current;
    previous.current = percent;
    if (!grew || !m.decorative) return;
    x.set(-1);
    x.set(withTiming(1, { ...m.timing('long', 'inOut'), duration: 1200 }));
  }, [percent, m, x]);

  const band = spacing[24];
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -band + ((x.get() + 1) / 2) * (width + band) }],
  }));
  const g = theme.gradients.sheen;

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Reanimated.View style={[{ width: band, height: '100%' }, style]}>
        <LinearGradient
          colors={g.colors}
          locations={g.locations}
          start={g.start}
          end={g.end}
          style={StyleSheet.absoluteFill}
        />
      </Reanimated.View>
    </View>
  );
}
