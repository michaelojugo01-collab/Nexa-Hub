import Ionicons from '@expo/vector-icons/Ionicons';
import type { ChatMessage } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { PriceText } from '@/components';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { timeOf } from './chat-ui';
import type { Pending } from './outbox';

/** One message: text, photos, a product or order card, and the server's warning if flagged. */
export function MessageBubble({
  m,
  showStatus,
  buyerSide,
  onLongPress,
  onReportFlag,
}: {
  m: ChatMessage;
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
      className={cn('px-4 py-1', mine ? 'items-end' : 'items-start')}
      testID={`message-${m.id}`}>
      <Pressable
        onLongPress={onLongPress}
        testID={`message-${m.id}-bubble`}
        accessibilityRole="text"
        accessibilityHint={copy.chat.messageMenu}
        className={cn(
          'max-w-[80%] gap-2 rounded-2xl px-3 py-2',
          mine ? 'bg-primary' : 'bg-surface-muted',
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
              <Image
                key={a.id}
                source={{ uri: a.url }}
                style={{
                  width: m.attachments.length > 1 ? 110 : 220,
                  height: m.attachments.length > 1 ? 110 : 165,
                  borderRadius: 12,
                }}
                contentFit="cover"
                cachePolicy="none"
                accessibilityLabel={copy.chat.photo}
                testID={`message-${m.id}-photo`}
              />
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
            className="w-56 gap-1 overflow-hidden rounded-xl bg-surface">
            {m.product.imageUrl ? (
              <Image
                source={{ uri: m.product.imageUrl }}
                style={{ width: '100%', height: 110 }}
                contentFit="cover"
              />
            ) : null}
            <View className="gap-0.5 px-2 pb-2">
              <Text className="text-sm font-semibold text-text" numberOfLines={2}>
                {m.product.title}
              </Text>
              <PriceText amountKobo={m.product.price.amountKobo} />
            </View>
          </Pressable>
        ) : null}
        {m.order ? (
          <View className="w-56 gap-1 rounded-xl bg-surface p-2" testID={`message-${m.id}-order`}>
            <View className="flex-row items-center gap-1">
              <Ionicons name="receipt-outline" size={14} color={colors.textMuted} />
              <Text className="text-xs text-text-muted">{copy.chat.orderCard}</Text>
            </View>
            <Text className="text-sm font-semibold text-text" numberOfLines={2}>
              {m.order.title}
            </Text>
            <PriceText amountKobo={m.order.price.amountKobo} />
            {buyerSide ? (
              <View className="flex-row gap-3 pt-1">
                <Pressable
                  onPress={() => router.push(`/orders/${m.order!.orderId}`)}
                  testID={`message-${m.id}-order-open`}>
                  <Text className="text-xs font-semibold text-text underline">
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
                  testID={`message-${m.id}-order-report`}>
                  <Text className="text-xs font-semibold text-text underline">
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
            'self-end text-[10px]',
            mine ? 'text-text-inverse opacity-70' : 'text-text-subtle',
          )}>
          {timeOf(m.createdAt)}
        </Text>
      </Pressable>
      {m.flag ? (
        <View
          className="mt-1 max-w-[85%] flex-row gap-2 rounded-xl bg-warning-bg p-2"
          testID={`message-${m.id}-flag`}>
          <Ionicons name="warning-outline" size={16} color={colors.warning} />
          <View className="flex-1 gap-1">
            <Text className="text-xs text-text">{m.flag.message}</Text>
            {!mine ? (
              <Pressable
                onPress={onReportFlag}
                accessibilityRole="button"
                testID={`message-${m.id}-flag-report`}>
                <Text className="text-xs font-semibold text-text underline">
                  {copy.chat.flagReport}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {showStatus && mine && !removed ? (
        <Text className="mt-0.5 text-[11px] text-text-muted" testID={`message-${m.id}-status`}>
          {m.status === 'seen' ? copy.chat.seen : copy.chat.sent}
        </Text>
      ) : null}
    </View>
  );
}

/** A message still on its way (or failed): tap to retry. */
export function PendingBubble({ p, onRetry }: { p: Pending; onRetry: () => void }) {
  return (
    <View className="items-end px-4 py-1" testID={`pending-${p.clientMessageId}`}>
      <Pressable
        onPress={p.status === 'failed' ? onRetry : undefined}
        accessibilityRole={p.status === 'failed' ? 'button' : 'text'}
        className="max-w-[80%] gap-2 rounded-2xl bg-primary px-3 py-2 opacity-70">
        {p.photos.length ? (
          <View className="flex-row flex-wrap gap-1">
            {p.photos.map((ph) => (
              <Image
                key={ph.image.uri}
                source={{ uri: ph.image.uri }}
                style={{ width: 110, height: 110, borderRadius: 12 }}
              />
            ))}
          </View>
        ) : null}
        {p.text ? <Text className="text-base text-text-inverse">{p.text}</Text> : null}
      </Pressable>
      <Text
        className={cn(
          'mt-0.5 text-[11px]',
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
