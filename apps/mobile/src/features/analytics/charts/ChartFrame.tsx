import type { ReactNode } from 'react';
import { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/components';

/**
 * Every chart sits in this frame: it measures the width, gives screen readers the server's
 * one-sentence summary, and offers "View as table" (F11 accessibility).
 */
export function ChartFrame({
  summary,
  table,
  children,
  needsWidth = true,
  testID,
}: {
  /** The server's sentence for screen readers. */
  summary: string;
  table: ReactNode;
  children: (width: number) => ReactNode;
  /** Charts drawn by the chart library need the measured width; plain views don't. */
  needsWidth?: boolean;
  testID: string;
}) {
  const [width, setWidth] = useState(0);
  const [asTable, setAsTable] = useState(false);
  return (
    <View testID={testID}>
      <View
        accessible={!asTable}
        accessibilityRole="image"
        accessibilityLabel={summary}
        onLayout={(e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width))}
        testID={`${testID}-chart`}>
        {asTable ? table : width > 0 || !needsWidth ? children(width) : null}
      </View>
      <Pressable
        onPress={() => setAsTable((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={asTable ? 'View as chart' : 'View as table'}
        hitSlop={8}
        className="self-end pt-2"
        testID={`${testID}-toggle`}>
        <Text className="text-xs font-display text-text-muted">
          {asTable ? 'View as chart' : 'View as table'}
        </Text>
      </Pressable>
    </View>
  );
}

/** Rows for "View as table": label and the already-formatted value(s). */
export function ChartTable({
  rows,
  headers,
  testID,
}: {
  rows: { key: string; label: string; values: string[] }[];
  headers: string[];
  testID: string;
}) {
  return (
    <View className="rounded-md border border-border" testID={testID}>
      <View className="flex-row border-b border-border bg-surface-muted px-3 py-2">
        {headers.map((h, i) => (
          <Text
            key={h}
            className={
              i === 0
                ? 'flex-1 text-xs font-display text-text'
                : 'w-24 text-right text-xs font-display text-text'
            }>
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View
          key={r.key}
          className="flex-row border-b border-border px-3 py-2"
          accessible
          accessibilityLabel={`${r.label}: ${r.values.join(', ')}`}>
          <Text className="flex-1 text-xs text-text" numberOfLines={1}>
            {r.label}
          </Text>
          {r.values.map((v, i) => (
            <Text key={i} className="w-24 text-right text-xs text-text">
              {v}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}
