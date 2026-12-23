import Ionicons from '@expo/vector-icons/Ionicons';
import { fontFamily, lightColors } from '@nexa/ui';
import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';

import { Button, Screen, Text } from '@/components';
import { track } from '@/lib/analytics';
import { QrCard } from '@/features/share/QrCard';
import { logger } from '@/lib/logger';
import { shareLink, shareOnWhatsapp, sharePng, type SvgRef } from '@/lib/share';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

// Image export sizes are data (the PNG's pixels and the drawing's own units), not layout.
// eslint-disable-next-line no-restricted-syntax -- exported image size, data not layout
const CARD = { width: 1080, height: 1080, preview: 240 };

// The card leaves the phone, so it always uses the light theme's colours, whoever shares it.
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
      await shareOnWhatsapp(message);
    } catch {
      toast.show(copy.kit.whatsappMissing, 'info');
      await other();
    }
  }

  async function other() {
    track('referral_share', { channel: 'other', source });
    try {
      await shareLink({ url: link, message, title: copy.kit.title });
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
      const shared = await sharePng(ref, {
        fileName: `nexa-${code.toLowerCase()}-${which}.png`,
        title: which === 'qr' ? copy.kit.qr : copy.kit.card,
        size: { width: CARD.width, height: CARD.height },
      });
      if (!shared) toast.show(copy.kit.failed, 'error');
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

        <QrCard
          value={`${link}&src=qr`}
          label={label}
          title={copy.kit.qr}
          hint={copy.kit.qrHint}
          shareLabel={copy.kit.qrShare}
          busy={busy === 'qr'}
          onShare={() => void shareImage('qr')}
          svgRef={qr}
          testID="share-kit-qr"
          shareTestID="share-kit-qr-share"
        />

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
