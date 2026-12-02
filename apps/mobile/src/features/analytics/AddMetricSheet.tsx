import Ionicons from '@expo/vector-icons/Ionicons';
import type { MetricDef } from '@nexa/api-contract';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { Badge, Sheet } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { KIND_LABEL } from './format';
import { SECTIONS } from './sections';

/** The metric catalogue by section, to add a widget (flagged metrics only when on). */
export function AddMetricSheet({
  visible,
  onClose,
  catalogue,
  added,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  catalogue: MetricDef[];
  added: string[];
  onAdd: (key: string) => void;
}) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  return (
    <Sheet visible={visible} onClose={onClose} title="Add a figure" testID="analytics-add-sheet">
      <ScrollView style={{ maxHeight: height * 0.65 }}>
        {SECTIONS.map((section) => {
          const metrics = catalogue.filter((m) => m.section === section.key);
          if (!metrics.length) return null;
          return (
            <View key={section.key} className="pb-3">
              <Text
                accessibilityRole="header"
                className="pb-1 pt-2 text-sm font-semibold text-text">
                {section.title}
              </Text>
              {metrics.map((m) => {
                const isAdded = added.includes(m.key);
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => onAdd(m.key)}
                    disabled={isAdded}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isAdded }}
                    accessibilityLabel={`${m.name}, ${KIND_LABEL[m.kind]}${isAdded ? ', already on your dashboard' : ''}`}
                    testID={`analytics-add-${m.key}`}
                    className="min-h-12 flex-row items-center gap-3 py-2 active:opacity-80">
                    <View className="flex-1">
                      <Text className="text-base text-text">{m.name}</Text>
                      <Text className="text-xs text-text-muted" numberOfLines={2}>
                        {m.description}
                      </Text>
                    </View>
                    {m.kind === 'estimated' ? <Badge label="Estimated" /> : null}
                    <Ionicons
                      name={isAdded ? 'checkmark-circle' : 'add-circle-outline'}
                      size={22}
                      color={isAdded ? colors.textSubtle : colors.text}
                    />
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}
