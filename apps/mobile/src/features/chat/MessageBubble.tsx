import Ionicons from '@expo/vector-icons/Ionicons';
import type { ChatMessage } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { PriceText, Text } from '@/components';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { timeOf } from './chat-ui';
import type { Pending } from './outbox';

/** One message: text, photos, a product or order card, and the server's warning if flagged. */
export function MessageBubble({
  m,
  tail = true,
  showStatus,
  buyerSide,
  onLongPress,
  onReportFlag,
}: {
  m: ChatMessage;
  /** Last of a run from one person: the small corner on the sender's side and a gap after. */
  tail?: boolean;
  /** Under your newest message: Sent / Seen. */
  showStatus: boolean;
  /** You're the buyer in a chat with a store: order cards link to your order. */
  buyerSide: boolean;
  onLongPress: () => void;
  onReportFlag: () => void;
}) {
  const { colors } = useTheme();
  const mine = m.fromMe;
  const removed = m.status === 'removed';
  return (
    <View
      className={cn('px-4 pt-0.5', tail ? 'pb-2' : 'pb-0.5', mine ? 'items-end' : 'items-start')}
      testID={`message-${m.id}`}>
      <Pressable
        onLongPress={onLongPress}
        testID={`message-${m.id}-bubble`}
        accessibilityRole="text"
        accessibilityHint={copy.chat.messageMenu}
        className={cn(
          // Soft corners with a small "tail" corner on the sender's side.
          'max-w-4/5 gap-1 rounded-xl px-4 py-2',
          mine ? 'bg-primary' : 'bg-surface-muted',
          tail && (mine ? 'rounded-br-sm' : 'rounded-bl-sm'),
          removed && 'border border-border bg-surface',
        )}>
        {removed ? (
          <Text className="text-sm italic text-text-muted" testID={`message-${m.id}-removed`}>
            {copy.chat.removed}
          </Text>
        ) : null}
        {m.attachments.length ? (
          <View className="flex-row flex-wrap gap-1">
            {m.attachments.map((a) => (
              <View
                key={a.id}
                className={cn(
                  'overflow-hidden rounded-lg',
                  m.attachments.length > 1 ? 'h-24 w-24' : 'aspect-4/3 w-chat-card',
                )}>
                <Image
                  source={{ uri: a.url }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  cachePolicy="none"
                  accessibilityLabel={copy.chat.photo}
                  testID={`message-${m.id}-photo`}
                />
              </View>
            ))}
          </View>
        ) : null}
        {m.product ? (
          <Pressable
            onPress={() =>
              router.push(`/product/${m.product!.storeSlug}/${m.product!.productSlug}`)
            }
            accessibilityRole="button"
            accessibilityLabel={`${copy.chat.viewProduct}: ${m.product.title}`}
            testID={`message-${m.id}-product`}
            className="w-chat-card gap-1 overflow-hidden rounded-lg bg-surface">
            {m.product.imageUrl ? (
              <View className="aspect-video w-full">
                <Image
                  source={{ uri: m.product.imageUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              </View>
            ) : null}
            <View className="gap-0.5 px-2 pb-2">
              <Text className="text-sm font-display text-text" numberOfLines={2}>
                {m.product.title}
              </Text>
              <PriceText amountKobo={m.product.price.amountKobo} />
            </View>
          </Pressable>
        ) : null}
        {m.order ? (
          <View
            className="w-chat-card gap-1 rounded-lg bg-surface p-3"
            testID={`message-${m.id}-order`}>
            <View className="flex-row items-center gap-1">
              <Ionicons name="receipt-outline" size={14} color={colors.textMuted} />
              <Text className="text-xs text-text-muted">{copy.chat.orderCard}</Text>
            </View>
            <Text className="text-sm font-display text-text" numberOfLines={2}>
              {m.order.title}
            </Text>
            <PriceText amountKobo={m.order.price.amountKobo} />
            {buyerSide ? (
              <View className="flex-row gap-4">
                <Pressable
                  onPress={() => router.push(`/orders/${m.order!.orderId}`)}
                  accessibilityRole="link"
                  className="min-h-12 justify-center"
                  testID={`message-${m.id}-order-open`}>
                  <Text className="text-xs font-display text-text underline">
                    {copy.chat.viewOrder}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/orders/[id]/report',
                      params: { id: m.order!.orderId },
                    })
                  }
                  accessibilityRole="link"
                  className="min-h-12 justify-center"
                  testID={`message-${m.id}-order-report`}>
                  <Text className="text-xs font-display text-text underline">
                    {copy.chat.reportProblem}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
        {m.text ? (
          <Text
            className={cn('text-base', mine ? 'text-text-inverse' : 'text-text')}
            selectable
            testID={`message-${m.id}-text`}>
            {m.text}
          </Text>
        ) : null}
        <Text
          className={cn(
            'self-end text-caption',
            mine ? 'text-text-inverse opacity-70' : 'text-text-subtle',
          )}>
          {timeOf(m.createdAt)}
        </Text>
      </Pressable>
      {m.flag ? (
        <View
          className="mt-1 max-w-4/5 flex-row gap-2 rounded-lg bg-warning-bg p-3"
          testID={`message-${m.id}-flag`}>
          <Ionicons name="warning-outline" size={16} color={colors.warning} />
          <View className="flex-1 gap-1">
            <Text className="text-xs text-text">{m.flag.message}</Text>
            {!mine ? (
              <Pressable
                onPress={onReportFlag}
                accessibilityRole="button"
                testID={`message-${m.id}-flag-report`}>
                <Text className="text-xs font-display text-text underline">
                  {copy.chat.flagReport}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {showStatus && mine && !removed ? (
        <Text className="mt-0.5 text-caption text-text-muted" testID={`message-${m.id}-status`}>
          {m.status === 'seen' ? copy.chat.seen : copy.chat.sent}
        </Text>
      ) : null}
    </View>
  );
}

/** A message still on its way (or failed): tap to retry. */
export function PendingBubble({ p, onRetry }: { p: Pending; onRetry: () => void }) {
  return (
    <View className="items-end px-4 pb-2 pt-0.5" testID={`pending-${p.clientMessageId}`}>
      <Pressable
        onPress={p.status === 'failed' ? onRetry : undefined}
        accessibilityRole={p.status === 'failed' ? 'button' : 'text'}
        className="max-w-4/5 gap-1 rounded-xl rounded-br-sm bg-primary px-4 py-2 opacity-70">
        {p.photos.length ? (
          <View className="flex-row flex-wrap gap-1">
            {p.photos.map((ph) => (
              <View key={ph.image.uri} className="h-24 w-24 overflow-hidden rounded-lg">
                <Image source={{ uri: ph.image.uri }} style={StyleSheet.absoluteFill} />
              </View>
            ))}
          </View>
        ) : null}
        {p.text ? <Text className="text-base text-text-inverse">{p.text}</Text> : null}
      </Pressable>
      <Text
        className={cn(
          'mt-0.5 text-caption',
          p.status === 'failed' ? 'text-error' : 'text-text-muted',
        )}
        onPress={p.status === 'failed' ? onRetry : undefined}
        accessibilityRole={p.status === 'failed' ? 'button' : 'text'}
        testID={`pending-${p.clientMessageId}-status`}>
        {p.status === 'sending'
          ? copy.chat.sending
          : p.offline
            ? copy.chat.failed
            : `${p.error ?? ''} ${copy.chat.failed}`.trim()}
      </Text>
    </View>
  );
}
