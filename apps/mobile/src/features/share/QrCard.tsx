import { lightColors } from '@nexa/ui';
import type { RefObject } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button, Text } from '@/components';
import type { SvgRef } from '@/lib/share';

const QR_SIZE = 200;

/** A QR code with a hint and "share or save it as a picture" (a store, a product, a referral). */
export function QrCard({
  value,
  label,
  title,
  hint,
  shareLabel,
  busy,
  onShare,
  svgRef,
  testID,
  shareTestID,
}: {
  value: string;
  /** The address in words, for screen readers. */
  label: string;
  title?: string;
  hint: string;
  shareLabel: string;
  busy: boolean;
  onShare: () => void;
  svgRef: RefObject<SvgRef | null>;
  testID: string;
  shareTestID: string;
}) {
  return (
    <View className="items-center gap-3 rounded-md border border-border p-4">
      {title ? <Text variant="label">{title}</Text> : null}
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`QR code for ${label}`}
        testID={testID}>
        <QRCode
          value={value}
          size={QR_SIZE}
          // Dark on light in both themes: many scanners can't read an inverted code.
          color={lightColors.text}
          backgroundColor={lightColors.surface}
          quietZone={12}
          ecl="M"
          getRef={(ref: SvgRef | null) => {
            svgRef.current = ref;
          }}
        />
      </View>
      <Text className="text-center text-caption text-text-muted">{hint}</Text>
      <Button
        label={shareLabel}
        variant="secondary"
        size="sm"
        loading={busy}
        onPress={onShare}
        testID={shareTestID}
      />
    </View>
  );
}
