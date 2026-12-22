import type { AffiliateBadge } from '@nexa/api-contract';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { Badge, Sheet, Text } from '@/components';
import { useFeatureFlag } from '@/lib/flags';

/** The store's "Top referrer" badge (the server's); tapping it says what it means. */
export function AffiliateBadgeChip({ badge }: { badge: AffiliateBadge | null | undefined }) {
  const on = useFeatureFlag('affiliateLeaderboard');
  const [open, setOpen] = useState(false);
  if (!on || !badge) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={badge.label}
        accessibilityHint={badge.explainer}
        hitSlop={14}
        testID="store-affiliate-badge">
        <Badge label={badge.label} variant="chrome" icon="trophy-outline" />
      </Pressable>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={badge.label}
        testID="affiliate-badge-sheet">
        <Text className="text-body text-text" testID="affiliate-badge-explainer">
          {badge.explainer}
        </Text>
      </Sheet>
    </>
  );
}
