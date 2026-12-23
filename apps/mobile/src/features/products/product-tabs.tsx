import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { cn } from '@/lib/cn';

import type { ProductTab } from './use-my-products';

export const PRODUCT_TABS: { key: ProductTab; label: string; empty: string }[] = [
  { key: 'live', label: 'Live', empty: 'Nothing on sale yet.' },
  { key: 'draft', label: 'Drafts', empty: 'No drafts. Products you start are saved here.' },
  { key: 'unpublished', label: 'Unpublished', empty: 'Nothing unpublished.' },
];

/** Live, Drafts, Unpublished: on the Store tab and the full product list. */
export function ProductTabs({
  tab,
  onChange,
}: {
  tab: ProductTab;
  onChange: (tab: ProductTab) => void;
}) {
  return (
    <View className="flex-row border-b border-border" accessibilityRole="tablist">
      {PRODUCT_TABS.map((t) => (
        <Pressable
          key={t.key}
          onPress={() => onChange(t.key)}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === t.key }}
          testID={`products-tab-${t.key}`}
          className={cn(
            'mr-5 min-h-12 justify-center border-b-2',
            tab === t.key ? 'border-primary' : 'border-transparent',
          )}>
          <Text
            className={cn('text-sm font-display', tab === t.key ? 'text-text' : 'text-text-muted')}>
            {t.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
