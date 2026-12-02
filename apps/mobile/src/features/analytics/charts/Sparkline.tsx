import { spacing } from '@nexa/ui';
import { useState } from 'react';
import { View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * A tiny trend line for a widget (the server's sparkline values, ≤ 31). Decorative: the
 * widget's text says the value and the change, so screen readers skip it.
 */
export function Sparkline({
  values,
  tone,
  testID,
}: {
  values: number[];
  tone: 'good' | 'bad' | 'neutral';
  testID?: string;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const color = tone === 'good' ? colors.success : tone === 'bad' ? colors.error : colors.textMuted;
  return (
    <View
      className="h-8"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}
      testID={testID}>
      {width > 0 && values.length > 1 ? (
        <LineChart
          data={values.map((value) => ({ value }))}
          width={width}
          height={spacing[8]}
          adjustToWidth
          disableScroll
          hideDataPoints
          hideAxesAndRules
          hideYAxisText
          yAxisLabelWidth={0}
          initialSpacing={0}
          endSpacing={0}
          thickness={2}
          color={color}
          isAnimated={false}
        />
      ) : null}
    </View>
  );
}
