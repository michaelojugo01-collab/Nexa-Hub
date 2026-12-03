import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Badge } from '@/components';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { useTheme } from '@/theme/ThemeProvider';

import { formatValue } from './format';
import { useAnalyticsSummary, useMetricCatalogue } from './use-analytics';

/** Seller Home (F10 → F11): three of today's figures from Analytics. */
export const HOME_HEADLINES = ['net_sales', 'orders', 'store_views'];
const TODAY = { range: 'today' as const, compare: true };

export function HomeHeadlines() {
  const { colors } = useTheme();
  const hidden = useHideAmounts((s) => s.hidden);
  const catalogue = useMetricCatalogue();
  const summary = useAnalyticsSummary(HOME_HEADLINES, TODAY);
  if (!summary.data || !catalogue.data) return null;
  return (
    <Pressable
      onPress={() => router.push('/seller/analytics')}
      accessibilityRole="button"
      accessibilityLabel="Open analytics"
      testID="home-analytics"
      className="mx-5 gap-2 rounded-lg border border-border bg-surface p-3 active:opacity-80">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-display text-text-muted">Today in Analytics</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </View>
      <View className="flex-row gap-3">
        {summary.data.metrics.map((m) => {
          const def = catalogue.byKey(m.key);
          if (!def) return null;
          return (
            <View key={m.key} className="flex-1 gap-0.5" testID={`home-analytics-${m.key}`}>
              <Text className="text-xs text-text-muted" numberOfLines={1}>
                {def.name}
              </Text>
              <Text
                className="text-base font-display text-text"
                numberOfLines={1}
                testID={`home-analytics-${m.key}-value`}>
                {formatValue(m.value, def.unit, hidden)}
              </Text>
              {def.kind === 'estimated' ? <Badge label="Estimated" /> : null}
            </View>
          );
        })}
      </View>
    </Pressable>
  );
}
