import Ionicons from '@expo/vector-icons/Ionicons';
import type { OwnReview } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, Input, Sheet, Skeleton, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { StarPicker } from './Stars';
import { useCreateReview, useReviewEligibility, useUpdateReview } from './use-reviews';

/**
 * Write (or edit once) a review for one completed order. The server says whether this order
 * can be reviewed and why not, the neutral prompt, the name line and the text limits. Text
 * is optional. Never asks for a particular rating and never offers anything for a review.
 */
export function ReviewSheet(props: ReviewSheetProps) {
  // A new order or a different review starts again from what the server has.
  return <ReviewSheetBody key={`${props.orderId ?? ''}:${props.existing?.id ?? ''}`} {...props} />;
}

type ReviewSheetProps = {
  /** The order being reviewed (null closes the sheet). */
  orderId: string | null;
  /** Editing: the buyer's own review (the server's canEdit decides whether Edit shows). */
  existing?: OwnReview | null;
  onClose: () => void;
  testID?: string;
};

function ReviewSheetBody({
  orderId,
  existing = null,
  onClose,
  testID = 'review-sheet',
}: ReviewSheetProps) {
  const { colors } = useTheme();
  const eligibility = useReviewEligibility(orderId);
  const create = useCreateReview();
  const update = useUpdateReview();
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [text, setText] = useState(existing?.text ?? '');
  const [tried, setTried] = useState(false);

  function close() {
    create.reset();
    update.reset();
    onClose();
  }

  const e = eligibility.data;
  const editing = !!existing;
  const trimmed = text.trim();
  const tooShort = !!e && trimmed.length > 0 && trimmed.length < e.textMin;
  const mutation = editing ? update : create;
  const result = editing ? update.data : create.data;

  function send() {
    setTried(true);
    if (!orderId || rating === null || tooShort) {
      haptics.error();
      return;
    }
    if (editing && existing) {
      update.mutate(
        { id: existing.id, body: { rating, text: trimmed || null } },
        { onSuccess: () => haptics.success() },
      );
    } else {
      create.mutate(
        { orderId, rating, text: trimmed || null },
        { onSuccess: () => haptics.success() },
      );
    }
  }

  let body;
  if (!orderId) {
    body = null;
  } else if (eligibility.isPending) {
    body = (
      <View className="gap-3 pb-2" testID={`${testID}-loading`}>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-32 w-full" />
      </View>
    );
  } else if (eligibility.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(eligibility.error) ? 'offline' : 'error'}
        message={errorMessage(eligibility.error)}
        onRetry={() => void eligibility.refetch()}
        retrying={eligibility.isFetching}
        testID={`${testID}-error`}
      />
    );
  } else if (result) {
    body = (
      <View className="gap-4 pb-2" testID={`${testID}-done`}>
        <View className="flex-row items-center gap-3">
          <Ionicons name="checkmark-circle" size={28} color={colors.success} />
          <Text className="flex-1 text-body text-text" testID={`${testID}-done-text`}>
            {result.status === 'held' ? copy.sheet.held : copy.sheet.posted}
          </Text>
        </View>
        <Button label={copy.sheet.done} onPress={close} fullWidth testID={`${testID}-close`} />
      </View>
    );
  } else if (!e!.allowed && !editing) {
    body = (
      <View className="gap-4 pb-2" testID={`${testID}-not-allowed`}>
        <Text className="font-display text-subheading text-text">{copy.sheet.notAllowed}</Text>
        <Text className="text-body text-text-muted" testID={`${testID}-reason`}>
          {e!.message}
        </Text>
        <Button label={copy.sheet.done} onPress={close} fullWidth testID={`${testID}-close`} />
      </View>
    );
  } else {
    const el = e!;
    body = (
      <View className="gap-4 pb-2" testID={`${testID}-form`}>
        <View className="flex-row items-center gap-3">
          {el.product.imageUrl ? (
            <Image
              source={{ uri: el.product.imageUrl }}
              contentFit="cover"
              accessible={false}
              className="h-12 w-12 rounded-md bg-surface-muted"
            />
          ) : null}
          <View className="flex-1">
            <Text className="font-display text-label text-text" numberOfLines={2}>
              {el.product.title}
            </Text>
            <Text className="text-caption text-text-muted" numberOfLines={1}>
              {[el.storeName, el.variantLabel].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <Text
          accessibilityRole="header"
          className="text-center font-display text-heading text-text"
          testID={`${testID}-prompt`}>
          {el.prompt}
        </Text>
        <StarPicker value={rating} onChange={setRating} testID={`${testID}-stars`} />
        {tried && rating === null ? (
          <Text className="text-center text-body-sm text-error" testID={`${testID}-need-rating`}>
            {copy.sheet.pickRating}
          </Text>
        ) : null}
        <Input
          label={copy.sheet.textLabel}
          helper={copy.sheet.counter(text.length, el.textMax)}
          error={tried && tooShort ? copy.sheet.tooShort(el.textMin) : undefined}
          value={text}
          onChangeText={setText}
          maxLength={el.textMax}
          multiline
          placeholder={copy.sheet.textPlaceholder}
          testID={`${testID}-text`}
        />
        <Text className="text-caption text-text-muted" testID={`${testID}-name-line`}>
          {el.nameLine}
        </Text>
        {mutation.isError ? (
          <Text className="text-body-sm text-error" testID={`${testID}-send-error`}>
            {errorMessage(mutation.error)}
          </Text>
        ) : null}
        <Button
          label={editing ? copy.sheet.save : copy.sheet.send}
          onPress={send}
          loading={mutation.isPending}
          fullWidth
          testID={`${testID}-send`}
        />
      </View>
    );
  }

  return (
    <Sheet
      visible={orderId !== null}
      onClose={close}
      title={editing ? copy.sheet.titleEdit : copy.sheet.titleNew}
      testID={testID}>
      {body}
    </Sheet>
  );
}
