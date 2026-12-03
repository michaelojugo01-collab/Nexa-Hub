import { View } from 'react-native';
import { Text } from '@/components';

/**
 * The buyer's name, partly masked phone number and the date, drawn over the reader and the
 * video. The server builds the label; it is also stamped into the PDF itself.
 */
export function WatermarkOverlay({
  label,
  testID = 'watermark',
}: {
  label: string | null | undefined;
  testID?: string;
}) {
  if (!label) return null;
  const rows = Array.from({ length: 5 }, (_, i) => i);
  return (
    <View
      pointerEvents="none"
      className="absolute inset-0 justify-around overflow-hidden"
      accessibilityLabel={`Licensed to ${label}`}
      testID={testID}>
      {rows.map((i) => (
        <Text
          key={i}
          numberOfLines={1}
          className={`-rotate-12 text-center text-sm font-display text-text-muted opacity-20 ${
            i % 2 ? 'pl-16' : 'pr-16'
          }`}>
          {label}
        </Text>
      ))}
    </View>
  );
}
