import {
  SERVICE_ANSWER_FILES_MAX,
  SERVICE_ANSWER_MAX_LENGTH,
  type Order,
  type RequirementQuestion,
  type ServiceAnswer,
  type ServiceFile,
} from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { useOrder } from '@/features/checkout/use-orders';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { isApiError } from '@nexa/api-contract';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { FilePickerField } from './OrderFiles';
import { BriefAnswers } from './OrderParts';
import { useSaveRequirements } from './use-services';

const words = copy.briefForm;
const SAVE_DELAY_MS = 1500;

/**
 * /orders/[id]/brief: the seller's questions, after payment. Answers save as the buyer types
 * ("finish later" loses nothing); sending them starts the delivery clock, which is the
 * server's. Once sent it shows the answers instead.
 */
export function BriefScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useOrder(id);
  const info = order.data?.service;

  let body;
  if (order.isPending) {
    body = (
      <View className="gap-4 px-5 py-4" testID="brief-loading">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-24 w-full" />
      </View>
    );
  } else if (!info) {
    body = (
      <ErrorState
        variant={isOfflineError(order.error) ? 'offline' : 'error'}
        message={order.error ? errorMessage(order.error) : undefined}
        onRetry={() => void order.refetch()}
        testID="brief-error"
      />
    );
  } else if (info.can.submitRequirements) {
    return <BriefForm key={id} order={order.data!} />;
  } else {
    body =
      info.requirements.submittedAt || info.requirements.questions.length === 0 ? (
        <View className="gap-5 px-5 py-4" testID="brief-sent">
          <Text className="text-body-sm text-text-muted">{words.doneBody}</Text>
          <BriefAnswers orderId={id} info={info} testID="brief-answers" />
        </View>
      ) : (
        <EmptyState
          icon="create-outline"
          title={info.statusLine}
          actionLabel={words.seeOrder}
          onAction={() => router.replace({ pathname: '/orders/[id]', params: { id } })}
          testID="brief-closed"
        />
      );
  }
  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="brief">
      <ItemHeader title={words.title} subtitle={info?.title} testID="brief-header" />
      {body}
    </Screen>
  );
}

type Answers = Record<string, { text: string; choices: string[]; files: ServiceFile[] }>;

function answersFrom(order: Order): Answers {
  const { questions, answers } = order.service!.requirements;
  return Object.fromEntries(
    questions.map((q) => {
      const a = answers.find((x) => x.questionId === q.id);
      return [q.id, { text: a?.text ?? '', choices: a?.choices ?? [], files: a?.files ?? [] }];
    }),
  );
}

function toBody(questions: RequirementQuestion[], answers: Answers): ServiceAnswer[] {
  return questions.map((q) => {
    const a = answers[q.id]!;
    if (q.kind === 'choice') return { questionId: q.id, choices: a.choices };
    if (q.kind === 'file') return { questionId: q.id, fileIds: a.files.map((f) => f.id) };
    return { questionId: q.id, text: a.text };
  });
}

function BriefForm({ order }: { order: Order }) {
  const info = order.service!;
  const { questions, note } = info.requirements;
  const [answers, setAnswers] = useState<Answers>(() => answersFrom(order));
  const [missing, setMissing] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const save = useSaveRequirements(order.id);
  const latest = useRef(answers);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyUploading = Object.values(uploading).some(Boolean);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const seeOrder = () => router.replace({ pathname: '/orders/[id]', params: { id: order.id } });

  async function saveNow() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return true;
    dirty.current = false;
    try {
      await save.mutateAsync({ answers: toBody(questions, latest.current), submit: false });
      return true;
    } catch (error) {
      dirty.current = true;
      setNotice(errorMessage(error));
      return false;
    }
  }

  function set(id: string, patch: Partial<Answers[string]>) {
    latest.current = { ...latest.current, [id]: { ...latest.current[id]!, ...patch } };
    dirty.current = true;
    setAnswers(latest.current);
    setMissing((m) => m.filter((x) => x !== id));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
  }

  async function finishLater() {
    setNotice(null);
    setLeaving(true);
    const saved = await saveNow();
    setLeaving(false);
    if (saved) {
      toast.show(words.saved, 'success');
      seeOrder();
    }
  }

  async function submit() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setNotice(null);
    try {
      await save.mutateAsync({ answers: toBody(questions, latest.current), submit: true });
      dirty.current = false;
      setAsking(false);
      haptics.success();
      toast.show(words.sent, 'success');
      seeOrder();
    } catch (error) {
      setAsking(false);
      haptics.error();
      // The server names the answers it still needs.
      const fields = isApiError(error)
        ? (error.details as { fields?: string[] } | undefined)?.fields
        : undefined;
      setMissing(fields ?? []);
      setNotice(errorMessage(error));
    }
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      testID="brief"
      footer={
        <View className="gap-2">
          {notice ? <InlineNotice tone="error" message={notice} testID="brief-notice" /> : null}
          <Button
            label={busyUploading ? copy.files.uploading : words.send}
            onPress={() => {
              setNotice(null);
              setAsking(true);
            }}
            disabled={busyUploading}
            fullWidth
            testID="brief-send"
          />
          <Button
            label={words.save}
            variant="ghost"
            onPress={() => void finishLater()}
            loading={leaving}
            fullWidth
            testID="brief-save"
          />
        </View>
      }>
      <ItemHeader title={words.title} subtitle={info.title} testID="brief-header" />
      <View className="gap-6 px-5 py-4">
        <Text className="text-body-lg text-text" testID="brief-note">
          {note}
        </Text>
        {questions.map((q, i) => (
          <Question
            key={q.id}
            orderId={order.id}
            question={q}
            answer={answers[q.id]!}
            missing={missing.includes(q.id)}
            onChange={(patch) => set(q.id, patch)}
            onBusy={(busy) =>
              setUploading((u) => (!!u[q.id] === busy ? u : { ...u, [q.id]: busy }))
            }
            testID={`brief-q-${i}`}
          />
        ))}
      </View>

      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={words.confirmTitle}
        testID="brief-confirm">
        <View className="gap-4 pb-2">
          <Text className="text-body text-text">{words.confirmBody}</Text>
          <Button
            label={words.confirmYes}
            onPress={() => void submit()}
            loading={save.isPending}
            fullWidth
            testID="brief-confirm-yes"
          />
          <Button
            label={words.confirmNo}
            variant="secondary"
            onPress={() => setAsking(false)}
            fullWidth
            testID="brief-confirm-no"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function Question({
  orderId,
  question: q,
  answer,
  missing,
  onChange,
  onBusy,
  testID,
}: {
  orderId: string;
  question: RequirementQuestion;
  answer: Answers[string];
  missing: boolean;
  onChange: (patch: Partial<Answers[string]>) => void;
  onBusy: (busy: boolean) => void;
  testID: string;
}) {
  const long = q.kind === 'long_text';
  return (
    <View className="gap-2" testID={testID}>
      {q.kind === 'choice' || q.kind === 'file' ? (
        <View className="gap-1">
          <Text className="font-display text-label uppercase text-text-muted">{q.prompt}</Text>
          <Text className={missing ? 'text-caption text-error' : 'text-caption text-text-muted'}>
            {[
              missing ? words.needed : q.required ? null : words.optional,
              q.kind === 'choice' ? (q.multiple ? words.pickAny : words.pickOne) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ) : (
        <Input
          label={q.prompt}
          helper={q.required ? undefined : words.optional}
          error={missing ? words.needed : undefined}
          multiline={long}
          textAlignVertical={long ? 'top' : undefined}
          maxLength={SERVICE_ANSWER_MAX_LENGTH}
          value={answer.text}
          onChangeText={(text) => onChange({ text })}
          testID={`${testID}-text`}
        />
      )}
      {q.kind === 'choice' ? (
        <View className="flex-row flex-wrap gap-2">
          {q.options.map((o, n) => {
            const on = answer.choices.includes(o);
            return (
              <Chip
                key={o}
                label={o}
                selected={on}
                accessibilityRole={q.multiple ? 'checkbox' : 'button'}
                onPress={() =>
                  onChange({
                    choices: on
                      ? answer.choices.filter((c) => c !== o)
                      : q.multiple
                        ? [...answer.choices, o]
                        : [o],
                  })
                }
                testID={`${testID}-choice-${n}`}
              />
            );
          })}
        </View>
      ) : null}
      {q.kind === 'file' ? (
        <FilePickerField
          orderId={orderId}
          purpose="requirement"
          files={answer.files}
          max={SERVICE_ANSWER_FILES_MAX}
          onChange={(files) => onChange({ files })}
          onBusy={onBusy}
          testID={`${testID}-files`}
        />
      ) : null}
    </View>
  );
}
