import Ionicons from '@expo/vector-icons/Ionicons';
import type { PaymentMethod } from '@nexa/api-contract';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { methodWords, PAYMENT_METHODS } from './order-ui';

/** How the buyer pays: card, bank transfer or USSD (the buy sheet, joining a membership, Pay now). */
export function MethodChoice({
  value,
  onChange,
  hints,
  methods = PAYMENT_METHODS,
  testID,
}: {
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  /** Other words under a method (e.g. how a membership renews with it). */
  hints?: Partial<Record<PaymentMethod, string>>;
  /** R14: only the methods the server allows for this order. */
  methods?: PaymentMethod[];
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" className="gap-2">
      {methods.map((m) => {
        const selected = value === m;
        return (
          <Pressable
            key={m}
            onPress={() => onChange(m)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={methodWords[m].label}
            testID={`${testID}-method-${m}`}
            className={
              selected
                ? 'min-h-12 flex-row items-center gap-3 rounded-md border border-text px-3 py-3'
                : 'min-h-12 flex-row items-center gap-3 rounded-md border border-border px-3 py-3'
            }>
            <Ionicons
              name={selected ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={selected ? colors.text : colors.textMuted}
            />
            <View className="flex-1">
              <Text className="text-sm text-text">{methodWords[m].label}</Text>
              <Text className="text-xs text-text-muted">{hints?.[m] ?? methodWords[m].hint}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
