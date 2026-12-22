import type { Campus, PickupPointKind } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, ErrorState, Input, Sheet, Skeleton, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { ChoiceRow } from '@/features/physical-checkout/ChoiceRow';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { campusCopy } from './copy';
import { usePickupPoints, useSuggestPickupPoint } from './use-campus';

const copy = campusCopy.delivery;
const POINTS_MAX = 6;
const HOSTELS_MAX = 30;
const NAME_MAX = 60;
const KINDS: PickupPointKind[] = ['gate', 'faculty', 'library', 'student_centre', 'other_public'];

/** Campus pickup (R7): the seller ticks public places from the server's list, or suggests one. */
export function PickupPointsField({
  campus,
  value,
  onChange,
  testID,
}: {
  campus: Campus;
  value: string[];
  onChange: (ids: string[]) => void;
  testID: string;
}) {
  const points = usePickupPoints(campus.id);
  const [suggesting, setSuggesting] = useState(false);
  const full = value.length >= POINTS_MAX;

  return (
    <View className="gap-2" testID={testID}>
      <Text className="font-display text-label uppercase text-text-muted">{copy.points}</Text>
      <Text className="text-body-sm text-text-muted">{copy.pointsHelp(campus.shortName)}</Text>
      {points.isPending ? (
        <View className="gap-2" testID={`${testID}-loading`} accessibilityLabel="Loading">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </View>
      ) : !points.data ? (
        <ErrorState
          variant={isOfflineError(points.error) ? 'offline' : 'error'}
          message={errorMessage(points.error, copy.pointsError)}
          onRetry={() => void points.refetch()}
          retrying={points.isRefetching}
          testID={`${testID}-error`}
        />
      ) : (
        points.data.map((p) => {
          const on = value.includes(p.id);
          return (
            <ChoiceRow
              key={p.id}
              kind="checkbox"
              title={p.name}
              detail={p.hours}
              note={p.status === 'suggested' ? copy.waiting : null}
              selected={on}
              disabled={!on && full}
              onPress={() => onChange(on ? value.filter((id) => id !== p.id) : [...value, p.id])}
              testID={`${testID}-${p.id}`}
            />
          );
        })
      )}
      <Button
        label={copy.suggest}
        variant="ghost"
        size="sm"
        className="self-start"
        onPress={() => setSuggesting(true)}
        testID={`${testID}-suggest`}
      />
      <SuggestSheet
        campusId={campus.id}
        visible={suggesting}
        onClose={() => setSuggesting(false)}
        onSuggested={(id) => {
          setSuggesting(false);
          if (!full) onChange([...value, id]);
          toast.show(copy.suggested, 'success');
        }}
        testID={`${testID}-sheet`}
      />
    </View>
  );
}

function SuggestSheet({
  campusId,
  visible,
  onClose,
  onSuggested,
  testID,
}: {
  campusId: string;
  visible: boolean;
  onClose: () => void;
  onSuggested: (id: string) => void;
  testID: string;
}) {
  const suggest = useSuggestPickupPoint(campusId);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PickupPointKind | null>(null);
  const [note, setNote] = useState('');

  const send = () => {
    if (!kind) return;
    suggest.mutate(
      { name: name.trim(), kind, note: note.trim() || null },
      {
        onSuccess: (point) => {
          setName('');
          setKind(null);
          setNote('');
          onSuggested(point.id);
        },
      },
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={copy.suggest} testID={testID}>
      <View className="gap-4">
        <Text className="text-body-sm text-text-muted">{copy.suggestBody}</Text>
        <Input
          label={copy.suggestName}
          placeholder={copy.suggestPlaceholder}
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX}
          testID={`${testID}-name`}
        />
        <View className="gap-2">
          <Text className="font-display text-label uppercase text-text-muted">
            {copy.suggestKind}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {KINDS.map((k) => (
              <Chip
                key={k}
                label={copy.pointKinds[k]}
                selected={kind === k}
                onPress={() => setKind(k)}
                testID={`${testID}-kind-${k}`}
              />
            ))}
          </View>
        </View>
        <Input
          label={copy.suggestNote}
          value={note}
          onChangeText={setNote}
          maxLength={140}
          testID={`${testID}-note`}
        />
        {suggest.isError ? (
          <InlineNotice
            tone="error"
            message={errorMessage(suggest.error)}
            testID={`${testID}-error`}
          />
        ) : null}
        <Button
          label={copy.suggestSend}
          fullWidth
          disabled={!kind || name.trim().length < 3}
          loading={suggest.isPending}
          onPress={send}
          testID={`${testID}-send`}
        />
      </View>
    </Sheet>
  );
}

/** Hostel delivery (R7): the hostels a seller goes to. Names only; rooms come with an order. */
export function HostelsField({
  value,
  onChange,
  testID,
}: {
  value: string[];
  onChange: (hostels: string[]) => void;
  testID: string;
}) {
  const [name, setName] = useState('');
  const add = () => {
    const clean = name.trim();
    if (!clean) return;
    if (!value.some((h) => h.toLowerCase() === clean.toLowerCase())) onChange([...value, clean]);
    setName('');
  };
  return (
    <View className="gap-2" testID={testID}>
      <Text className="font-display text-label uppercase text-text-muted">{copy.hostels}</Text>
      {value.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {value.map((h, i) => (
            <Chip
              key={h}
              label={h}
              onRemove={() => onChange(value.filter((x) => x !== h))}
              testID={`${testID}-${i}`}
            />
          ))}
        </View>
      ) : null}
      {value.length < HOSTELS_MAX ? (
        <>
          <Input
            label={copy.hostelName}
            placeholder={copy.hostelPlaceholder}
            value={name}
            onChangeText={setName}
            onSubmitEditing={add}
            maxLength={NAME_MAX}
            helper={copy.hostelsHelp}
            testID={`${testID}-name`}
          />
          <Button
            label={copy.addHostel}
            variant="secondary"
            size="sm"
            className="self-start"
            disabled={!name.trim()}
            onPress={add}
            testID={`${testID}-add`}
          />
        </>
      ) : null}
    </View>
  );
}
