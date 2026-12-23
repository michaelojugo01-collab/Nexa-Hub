import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { shareTag, tagLink, type LinkTagSource } from '@nexa/api-contract';

import { Button, Sheet, Text } from '@/components';
import { QrCard } from '@/features/share/QrCard';
import { openExternal } from '@/lib/open-external';
import { logger } from '@/lib/logger';
import { shareLink, shareOnWhatsapp, sharePng, type SvgRef } from '@/lib/share';
import { storeLinkLabel, storeUrl } from '@/lib/store-links';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';
import { track } from '@/lib/analytics';
import { InlineTip } from '@/features/guidance/InlineTip';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

type ShareSource = Exclude<LinkTagSource, 'link'>;

/**
 * R6 share targets (tagged links by default). Instagram and TikTok take no link from other
 * apps (the link is copied for a bio or story); "Share link" is the OS sheet (other), the QR
 * code is tagged qr and Copy is copy_link.
 */
const TARGETS: {
  source: ShareSource;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { source: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp' },
  { source: 'instagram', label: 'Instagram', icon: 'logo-instagram' },
  { source: 'tiktok', label: 'TikTok', icon: 'logo-tiktok' },
  { source: 'x', label: 'X', icon: 'logo-x' },
];

type ShareStoreSheetProps = {
  visible: boolean;
  onClose: () => void;
  store: { name: string; slug: string };
  /** Share a product of this store instead (link /{store}/{product}, F4). */
  product?: { slug: string; title: string };
};

/**
 * Share a store: copy the link, the OS share sheet (WhatsApp, Instagram, SMS…), and a QR code
 * that can be shared or saved as an image (the OS sheet offers "Save image" / "Save to Files").
 */
export function ShareStoreSheet({ visible, onClose, store, product }: ShareStoreSheetProps) {
  const { colors } = useTheme();
  const qr = useRef<SvgRef | null>(null);
  const [sharingQr, setSharingQr] = useState(false);
  const plainUrl = product ? `${storeUrl(store.slug)}/${product.slug}` : storeUrl(store.slug);
  // R6: every shared link carries its target's tag (no personal data, only the source).
  const tagged = useFeatureFlag('vendorAnalytics');
  const own = useAuthStore((s) => s.user?.store?.slug === store.slug);
  const campaign = product ? 'product' : 'store';
  const linkFor = (source: ShareSource) =>
    tagged ? tagLink(plainUrl, shareTag(source, campaign)) : plainUrl;
  const url = linkFor('copy_link');
  const label = product
    ? `${storeLinkLabel(store.slug)}/${product.slug}`
    : storeLinkLabel(store.slug);
  const name = product?.title ?? store.name;
  const messageFor = (link: string) => `Check out ${name} on Nexa Hub: ${link}`;

  async function copy() {
    await Clipboard.setStringAsync(url);
    toast.show('Link copied', 'success');
  }

  /** R6: one target, one tag. The OS sheet can't tell which app was picked, so these are ours. */
  async function shareTo(source: ShareSource) {
    track('share_tapped', { productId: null, storeId: null });
    const link = linkFor(source);
    try {
      if (source === 'whatsapp') {
        await shareOnWhatsapp(messageFor(link));
      } else if (source === 'x') {
        await openExternal(
          `https://x.com/intent/post?text=${encodeURIComponent(`Check out ${name} on Nexa Hub`)}&url=${encodeURIComponent(link)}`,
        );
      } else if (source === 'instagram' || source === 'tiktok') {
        await Clipboard.setStringAsync(link);
        toast.show(
          `Link copied for ${source === 'instagram' ? 'Instagram' : 'TikTok'}. Paste it in your bio or story.`,
          'success',
        );
      } else {
        await openShareSheet(link);
      }
    } catch (error) {
      logger.warn('Share target failed', error);
      toast.show('Couldn’t open that app. Copy the link instead.', 'error');
    }
  }

  function makeTrackingLink() {
    onClose();
    router.push({
      pathname: '/seller/links',
      params: { create: '1', ...(product ? { product: product.slug } : {}) },
    });
  }

  async function openShareSheet(link = linkFor('other')) {
    const message = messageFor(link);
    track('share_tapped', { productId: null, storeId: null });
    try {
      await shareLink({
        url: link,
        message,
        iosMessage: `Check out ${name} on Nexa Hub`,
        title: `Share ${name}`,
      });
    } catch (error) {
      logger.warn('Share failed', error);
      toast.show('Couldn’t open sharing. Copy the link instead.', 'error');
    }
  }

  async function shareQr() {
    if (!qr.current) return;
    setSharingQr(true);
    try {
      const shared = await sharePng(qr.current, {
        name: `${store.slug}${product ? `-${product.slug}` : ''}-qr`,
        title: `${name} QR code`,
      });
      if (!shared) toast.show('Sharing isn’t available on this device.', 'error');
    } catch (error) {
      logger.warn('QR share failed', error);
      toast.show('Couldn’t share the QR code. Please try again.', 'error');
    } finally {
      setSharingQr(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={product ? 'Share product' : 'Share your store'}
      testID="share-sheet">
      <View className="gap-4">
        {visible ? <InlineTip tipId="share-whatsapp-status" testID="share-sheet-tip" /> : null}
        <Pressable
          onPress={copy}
          accessibilityRole="button"
          accessibilityLabel={`Copy link ${label}`}
          testID="share-copy"
          className="flex-row items-center justify-between rounded-md border border-border bg-surface-muted px-5 py-3 active:bg-border">
          <Text className="flex-1 text-base text-text" numberOfLines={1}>
            {label}
          </Text>
          <View className="flex-row items-center gap-1">
            <Ionicons name="copy-outline" size={18} color={colors.text} accessible={false} />
            <Text className="text-sm font-display text-text">Copy</Text>
          </View>
        </Pressable>

        {tagged ? (
          <View className="flex-row flex-wrap justify-between gap-y-2" testID="share-targets">
            {TARGETS.map((t) => (
              <Pressable
                key={t.source}
                onPress={() => void shareTo(t.source)}
                accessibilityRole="button"
                accessibilityLabel={`Share on ${t.label}`}
                testID={`share-target-${t.source}`}
                className="min-h-12 w-1/4 items-center gap-1 rounded-md py-2 active:bg-surface-muted">
                <View className="h-12 w-12 items-center justify-center rounded-full border border-border bg-surface-muted">
                  <Ionicons name={t.icon} size={20} color={colors.text} accessible={false} />
                </View>
                <Text className="text-xs text-text" numberOfLines={1}>
                  {t.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {tagged && own ? (
          <Button
            label="Make a tracking link"
            variant="secondary"
            onPress={makeTrackingLink}
            icon={<Ionicons name="analytics-outline" size={18} color={colors.text} />}
            fullWidth
            accessibilityHint="A named link that counts its own clicks and orders"
            testID="share-make-tracking-link"
          />
        ) : null}

        <Button
          label="Share link"
          onPress={() => void (tagged ? shareTo('other') : openShareSheet(plainUrl))}
          icon={<Ionicons name="share-outline" size={18} color={colors.textInverse} />}
          fullWidth
          accessibilityHint="Opens your phone’s share options, like WhatsApp or Instagram"
          testID="share-native"
        />

        <QrCard
          // F11: scans are counted as the "QR code" traffic source.
          value={
            tagged ? tagLink(`${plainUrl}?src=qr`, shareTag('qr', campaign)) : `${plainUrl}?src=qr`
          }
          label={label}
          hint="Print it or put it on your flyers. Scanning opens your store."
          shareLabel="Share or save QR image"
          busy={sharingQr}
          onShare={() => void shareQr()}
          svgRef={qr}
          testID="share-qr"
          shareTestID="share-qr-image"
        />
      </View>
    </Sheet>
  );
}
