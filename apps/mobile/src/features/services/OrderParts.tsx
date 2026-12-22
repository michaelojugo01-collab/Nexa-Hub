import type {
  ServiceDelivery,
  ServiceMoney,
  ServiceOrderInfo,
  ServiceTimelineEvent,
} from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Button, Card, Input, PriceText, Sheet, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { whenWords } from '@/features/disputes/dispute-ui';
import { InfoButton } from '@/features/guidance/InfoButton';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { FileRow } from './OrderFiles';
import { EVENT_ICON } from './stage';

/** Pieces both sides of a service order share. Every amount, date and sentence is the server's. */

/** Where the money is, in the server's words for this viewer. */
export function MoneyCard({
  money,
  title,
  showAmount = true,
  testID,
}: {
  money: ServiceMoney;
  title: string;
  showAmount?: boolean;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Card className="gap-2" testID={testID}>
      <View className="flex-row items-center gap-2">
        <Ionicons
          name={money.state === 'in_escrow' ? 'lock-closed-outline' : 'cash-outline'}
          size={18}
          color={colors.text}
          accessible={false}
        />
        <Text className="flex-1 font-display text-label uppercase text-text-muted">{title}</Text>
        <InfoButton explainer="service_escrow" className="-my-3 -mr-3" testID={`${testID}-info`} />
      </View>
      {showAmount ? (
        <PriceText amountKobo={money.amount.amountKobo} size="lg" testID={`${testID}-amount`} />
      ) : null}
      <Text className="text-body-sm text-text-muted" testID={`${testID}-label`}>
        {money.label}
      </Text>
    </Card>
  );
}

/** One delivery: the seller's message, files to download and links. */
export function DeliveryCard({
  orderId,
  delivery,
  testID,
}: {
  orderId: string;
  delivery: ServiceDelivery;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Card className="gap-3" testID={testID}>
      <View className="gap-0.5">
        <Text accessibilityRole="header" className="font-display text-subheading text-text">
          {copy.order.delivery(delivery.number)}
        </Text>
        <Text className="text-caption text-text-muted">{whenWords(delivery.at)}</Text>
      </View>
      <Text className="text-body text-text" testID={`${testID}-message`}>
        {delivery.message}
      </Text>
      {delivery.files.map((f, i) => (
        <FileRow key={f.id} orderId={orderId} file={f} testID={`${testID}-file-${i}`} />
      ))}
      {delivery.links.map((l, i) => (
        <Pressable
          key={l.url}
          onPress={() => void Linking.openURL(l.url)}
          accessibilityRole="link"
          accessibilityLabel={l.label ?? l.url}
          className="min-h-12 flex-row items-center gap-3 rounded-md border border-border px-3 py-2 active:bg-surface-muted"
          testID={`${testID}-link-${i}`}>
          <Ionicons name="link-outline" size={20} color={colors.text} accessible={false} />
          <Text className="flex-1 text-body text-text underline" numberOfLines={2}>
            {l.label ?? l.url}
          </Text>
        </Pressable>
      ))}
    </Card>
  );
}

/** The order's record, oldest first: who did what and when. Notes, not a conversation. */
export function ServiceTimeline({
  info,
  viewer,
  testID,
}: {
  info: ServiceOrderInfo;
  viewer: 'buyer' | 'seller';
  testID: string;
}) {
  const { colors } = useTheme();
  const who = (actor: ServiceTimelineEvent['actor']) =>
    actor === viewer
      ? copy.you
      : actor === 'buyer'
        ? info.buyer.firstName
        : actor === 'seller'
          ? info.seller.storeName
          : copy.nexa;
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="font-display text-subheading text-text">
        {copy.order.timeline}
      </Text>
      <View testID={testID} accessibilityRole="list">
        {info.timeline.map((e, i) => (
          <View
            key={e.id}
            className="flex-row gap-3"
            accessible
            accessibilityLabel={[e.title, who(e.actor), whenWords(e.at), e.text]
              .filter(Boolean)
              .join(', ')}
            testID={`${testID}-${i}`}>
            <View className="items-center">
              <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-muted">
                <Ionicons name={EVENT_ICON[e.type]} size={14} color={colors.text} />
              </View>
              {i < info.timeline.length - 1 ? <View className="w-px flex-1 bg-border" /> : null}
            </View>
            <View className="flex-1 gap-1 pb-5">
              <Text className="text-body text-text">{e.title}</Text>
              <Text className="text-caption text-text-muted">
                {`${who(e.actor)} · ${whenWords(e.at)}`}
              </Text>
              {e.text ? <Text className="text-body-sm text-text">{e.text}</Text> : null}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A short piece of writing in a sheet (a note, what to change). A refusal shows inside it. */
export function WriteSheet({
  visible,
  onClose,
  title,
  body,
  extra,
  label,
  placeholder,
  helper,
  sendLabel,
  minLength = 1,
  maxLength,
  pending,
  error,
  onSend,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  body: string;
  /** The server's words above the field (e.g. "1 revision left"). */
  extra?: string;
  label: string;
  placeholder?: string;
  helper?: string;
  sendLabel: string;
  minLength?: number;
  maxLength: number;
  pending: boolean;
  error: string | null;
  onSend: (text: string) => void;
  testID: string;
}) {
  const [text, setText] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title={title} testID={testID}>
      <View className="gap-4 pb-2">
        <Text className="text-body text-text-muted">{body}</Text>
        {extra ? (
          <Text className="font-display text-label text-text" testID={`${testID}-extra`}>
            {extra}
          </Text>
        ) : null}
        <Input
          label={label}
          placeholder={placeholder}
          helper={helper}
          multiline
          textAlignVertical="top"
          maxLength={maxLength}
          value={text}
          onChangeText={setText}
          testID={`${testID}-text`}
        />
        {error ? <InlineNotice tone="error" message={error} testID={`${testID}-error`} /> : null}
        <Button
          label={sendLabel}
          onPress={() => onSend(text.trim())}
          loading={pending}
          disabled={text.trim().length < minLength}
          fullWidth
          testID={`${testID}-send`}
        />
      </View>
    </Sheet>
  );
}

/** The buyer's answers, read only (both sides). */
export function BriefAnswers({
  orderId,
  info,
  testID,
}: {
  orderId: string;
  info: ServiceOrderInfo;
  testID: string;
}) {
  const { questions, answers } = info.requirements;
  return (
    <View className="gap-5" testID={testID}>
      {questions.map((q, i) => {
        const a = answers.find((x) => x.questionId === q.id);
        const text = a?.text?.trim() || a?.choices?.join(', ');
        return (
          <View key={q.id} className="gap-2" testID={`${testID}-${i}`}>
            <Text className="font-display text-label text-text-muted">{q.prompt}</Text>
            {text ? <Text className="text-body text-text">{text}</Text> : null}
            {a?.files?.map((f, n) => (
              <FileRow key={f.id} orderId={orderId} file={f} testID={`${testID}-${i}-file-${n}`} />
            ))}
            {!text && !a?.files?.length ? (
              <Text className="text-body text-text-muted">{copy.briefForm.noAnswer}</Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
