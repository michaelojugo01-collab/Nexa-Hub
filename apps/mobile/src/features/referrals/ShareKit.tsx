import Ionicons from '@expo/vector-icons/Ionicons';
import { fontFamily, lightColors } from '@nexa/ui';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';

import { Button, Screen, Text } from '@/components';
import { track } from '@/lib/analytics';
import { logger } from '@/lib/logger';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

/** The part of react-native-svg's Svg instance we use. */
type SvgRef = {
  toDataURL: (
    callback: (base64: string) => void,
    options?: { width: number; height: number },
  ) => void;
};

// Image export sizes are data (the PNG's pixels and the drawing's own units), not layout.
// eslint-disable-next-line no-restricted-syntax -- exported image size, data not layout
const CARD = { width: 1080, height: 1080, preview: 240 };
const QR_SIZE = 180;

// Both pictures leave the phone, so they always use the light theme: a white-on-black QR code
// can't be read by many scanners, and the card must look the same whoever shares it.
const INK = lightColors.text;
const PAPER = lightColors.surface;

type Props = {
  code: string;
  link: string;
  /** The server's prefilled message (it already contains the link). */
  message: string;
  /** The picture's words (an ambassador's campus poster); default: the referral card. */
  headline?: string;
  line?: string;
  /** Which kit: the referral programme or an ambassador's campus link. */
  source?: 'referral' | 'ambassador';
  /** Shown under the pictures (e.g. an ambassador's tips). */
  children?: ReactNode;
  testID?: string;
};

/** Shares the server's link and message: WhatsApp, other apps, a QR code and an image card. */
export function ShareKit({
  code,
  link,
  message,
  headline = copy.kit.cardHeadline,
  line = copy.kit.cardUse,
  source = 'referral',
  children,
  testID = 'share-kit',
}: Props) {
  const { colors } = useTheme();
  const qr = useRef<SvgRef | null>(null);
  const card = useRef<SvgRef | null>(null);
  const [busy, setBusy] = useState<'qr' | 'card' | null>(null);

  async function whatsapp() {
    track('referral_share', { channel: 'whatsapp', source });
    try {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
    } catch {
      toast.show(copy.kit.whatsappMissing, 'info');
      await other();
    }
  }

  async function other() {
    track('referral_share', { channel: 'other', source });
    try {
      await Share.share(Platform.select({ ios: { message, url: link }, default: { message } }), {
        dialogTitle: copy.kit.title,
      });
    } catch (error) {
      logger.warn('Share failed', error);
      toast.show(copy.kit.failed, 'error');
    }
  }

  async function shareImage(which: 'qr' | 'card') {
    const ref = which === 'qr' ? qr.current : card.current;
    if (!ref) return;
    setBusy(which);
    track('referral_share', { channel: which === 'qr' ? 'qr_image' : 'card_image', source });
    try {
      const base64 = await new Promise<string>((resolve) =>
        ref.toDataURL(resolve, { width: CARD.width, height: CARD.height }),
      );
      const file = new File(Paths.cache, `nexa-${code.toLowerCase()}-${which}.png`);
      if (file.exists) file.delete();
      file.create();
      await file.write(base64, { encoding: 'base64' });
      if (!(await Sharing.isAvailableAsync())) {
        toast.show(copy.kit.failed, 'error');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle: which === 'qr' ? copy.kit.qr : copy.kit.card,
      });
    } catch (error) {
      logger.warn('Image share failed', error);
      toast.show(copy.kit.failed, 'error');
    } finally {
      setBusy(null);
    }
  }

  const label = link.replace(/^https?:\/\//, '');
  return (
    <Screen
      scroll
      testID={testID}
      footer={
        <Button
          label={copy.kit.whatsapp}
          onPress={() => void whatsapp()}
          icon={<Ionicons name="logo-whatsapp" size={18} color={colors.textInverse} />}
          fullWidth
          testID="share-kit-whatsapp"
        />
      }>
      <View className="gap-4 pt-4">
        <Button
          label={copy.kit.other}
          variant="secondary"
          onPress={() => void other()}
          icon={<Ionicons name="share-outline" size={18} color={colors.text} />}
          fullWidth
          testID="share-kit-other"
        />

        <View className="items-center gap-3 rounded-md border border-border p-4">
          <Text variant="label">{copy.kit.qr}</Text>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`QR code for ${label}`}
            testID="share-kit-qr">
            <QRCode
              value={`${link}&src=qr`}
              size={QR_SIZE}
              color={INK}
              backgroundColor={PAPER}
              quietZone={12}
              ecl="M"
              getRef={(ref: SvgRef | null) => {
                qr.current = ref;
              }}
            />
          </View>
          <Text className="text-center text-caption text-text-muted">{copy.kit.qrHint}</Text>
          <Button
            label={copy.kit.qrShare}
            variant="secondary"
            size="sm"
            loading={busy === 'qr'}
            onPress={() => void shareImage('qr')}
            testID="share-kit-qr-share"
          />
        </View>

        <View className="items-center gap-3 rounded-md border border-border p-4">
          <Text variant="label">{copy.kit.card}</Text>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`${headline}. ${line} ${code}`}
            testID="share-kit-card">
            <Svg
              ref={(ref) => {
                card.current = ref as unknown as SvgRef | null;
              }}
              width={CARD.preview}
              height={CARD.preview}
              viewBox={`0 0 ${CARD.width} ${CARD.height}`}>
              <Rect x={0} y={0} width={CARD.width} height={CARD.height} fill={INK} />
              <SvgText
                x={CARD.width / 2}
                y={200}
                fill={PAPER}
                fontFamily={fontFamily.display}
                fontSize={64}
                letterSpacing={8}
                textAnchor="middle">
                NEXA HUB
              </SvgText>
              <SvgText
                x={CARD.width / 2}
                y={430}
                fill={PAPER}
                fontFamily={fontFamily.display}
                fontSize={72}
                textAnchor="middle">
                {headline.toUpperCase()}
              </SvgText>
              <SvgText
                x={CARD.width / 2}
                y={580}
                fill={PAPER}
                fontFamily={fontFamily.display}
                fontSize={48}
                textAnchor="middle">
                {line.toUpperCase()}
              </SvgText>
              <SvgText
                x={CARD.width / 2}
                y={740}
                fill={PAPER}
                fontFamily={fontFamily.display}
                fontSize={code.length > 12 ? 96 : 140}
                letterSpacing={6}
                textAnchor="middle">
                {code}
              </SvgText>
              <SvgText x={CARD.width / 2} y={940} fill={PAPER} fontSize={40} textAnchor="middle">
                {label.replace(/&utm_[a-z]+=[^&]*/g, '')}
              </SvgText>
            </Svg>
          </View>
          <Text className="text-center text-caption text-text-muted">{copy.kit.cardHint}</Text>
          <Button
            label={copy.kit.cardShare}
            variant="secondary"
            size="sm"
            loading={busy === 'card'}
            onPress={() => void shareImage('card')}
            testID="share-kit-card-share"
          />
        </View>
        {children}
      </View>
    </Screen>
  );
}
