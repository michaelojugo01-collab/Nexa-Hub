import Ionicons from '@expo/vector-icons/Ionicons';
import type { AnnouncementPlacement, ExplainerKey, GuidanceTarget } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, IconButton, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { ExplainerSheet } from './ExplainerSheet';
import { guidanceTarget } from './targets';
import { useAnnouncements, useDismissAnnouncement, useSellerChecklist } from './use-guidance';

/** Opens a guidance target: a screen, or an explainer sheet. */
function useGuidanceAction() {
  const [explainer, setExplainer] = useState<ExplainerKey | null>(null);
  const open = (target: GuidanceTarget | null) => {
    const to = guidanceTarget(target);
    if (!to) return;
    if ('explainer' in to) setExplainer(to.explainer);
    else router.push(to.href);
  };
  const sheet = (
    <ExplainerSheet
      explainerKey={explainer ?? 'pay_what_you_want'}
      visible={explainer !== null}
      onClose={() => setExplainer(null)}
    />
  );
  return { open, sheet };
}

/**
 * Announcement cards for one place (R1: one per release flag, while it is on). The server
 * decides which show; dismissing one is stored on the server. Nothing shows while loading or on
 * an error: the cards are extra.
 */
export function AnnouncementCards({ placement }: { placement: AnnouncementPlacement }) {
  const { colors } = useTheme();
  const list = useAnnouncements(placement);
  const dismiss = useDismissAnnouncement(placement);
  const action = useGuidanceAction();
  const items = list.data?.data ?? [];
  if (items.length === 0) return null;
  return (
    <View className="gap-3" testID={`announcements-${placement}`}>
      {items.map((a) => (
        <Card key={a.id} className="gap-2" testID={`announcement-${a.id}`}>
          <View className="flex-row items-start gap-2">
            <Ionicons name="sparkles-outline" size={20} color={colors.text} />
            <Text variant="label" className="flex-1 pt-0.5 text-text">
              {a.title}
            </Text>
            <IconButton
              icon="close"
              onPress={() => dismiss.mutate(a.id)}
              accessibilityLabel={`Dismiss: ${a.title}`}
              className="-mr-3 -mt-3"
              testID={`announcement-${a.id}-dismiss`}
            />
          </View>
          <Text className="text-body-sm text-text-muted">{a.body}</Text>
          {a.actionLabel ? (
            <Button
              label={a.actionLabel}
              variant="secondary"
              size="sm"
              onPress={() => action.open(a.actionTarget)}
              testID={`announcement-${a.id}-action`}
            />
          ) : null}
        </Card>
      ))}
      {action.sheet}
    </View>
  );
}

/**
 * The seller checklist (store dashboard). Steps and progress are the server's; optional R1
 * steps appear only while their flag is on. Hidden once everything is done.
 */
export function SellerChecklistCard() {
  const { colors } = useTheme();
  const checklist = useSellerChecklist();
  const action = useGuidanceAction();
  const c = checklist.data;
  if (!c || c.complete) return null;
  return (
    <Card className="gap-1" testID="seller-checklist">
      <View className="flex-row items-center justify-between">
        <Text variant="label" accessibilityRole="header" className="text-text">
          Get set up
        </Text>
        <Text className="text-caption text-text-muted" testID="seller-checklist-progress">
          {c.progressLabel}
        </Text>
      </View>
      {c.items.map((item) => (
        <View
          key={item.key}
          className="min-h-12 flex-row items-center gap-3 py-2"
          testID={`checklist-${item.key}`}>
          <Ionicons
            name={item.done ? 'checkmark-circle' : 'ellipse-outline'}
            size={22}
            color={item.done ? colors.success : colors.textMuted}
            accessibilityLabel={item.done ? 'Done' : 'To do'}
          />
          <View className="flex-1">
            <Text className={item.done ? 'text-body text-text-muted' : 'text-body text-text'}>
              {item.title}
              {item.optional ? ' (optional)' : ''}
            </Text>
            {!item.done ? <Text className="text-caption text-text-muted">{item.body}</Text> : null}
          </View>
          {!item.done && item.target ? (
            <IconButton
              icon="chevron-forward"
              onPress={() => action.open(item.target)}
              accessibilityLabel={item.title}
              testID={`checklist-${item.key}-go`}
            />
          ) : null}
        </View>
      ))}
      {action.sheet}
    </Card>
  );
}
