import { DISPUTE_NOTE_MAX, type Dispute } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Input, Sheet } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { EvidencePicker } from './EvidencePicker';
import { applyDispute } from './use-disputes';
import { useEvidence } from './use-evidence';

export type NoteMode = 'note' | 'photos' | 'escalate';

/**
 * Adds one entry to the case's timeline: a note (with optional photos), photos only, or the
 * buyer's "Ask Nexa to review" with an optional note. Not a message: there are no replies.
 */
export function NoteSheet({
  dispute,
  mode,
  onClose,
}: {
  dispute: Dispute;
  mode: NoteMode | null;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const evidence = useEvidence();
  const save = useMutation({
    mutationFn: () => {
      const body = { note: note.trim() || undefined, evidenceIds: evidence.ids };
      if (mode === 'escalate') return api.escalateDispute(dispute.id, { note: body.note });
      if (mode === 'photos') return api.addDisputeEvidence(dispute.id, evidence.ids);
      return api.addDisputeNote(dispute.id, body);
    },
    onSuccess: (d) => {
      applyDispute(d);
      if (mode !== 'escalate') toast.show(copy.note.added, 'success');
      close();
    },
  });

  function close() {
    setNote('');
    evidence.clear();
    save.reset();
    onClose();
  }

  const title =
    mode === 'escalate'
      ? copy.status.escalateTitle
      : mode === 'photos'
        ? copy.note.photosTitle
        : copy.note.title;
  const ready =
    !evidence.busy &&
    (mode === 'escalate' || (mode === 'photos' ? evidence.ids.length > 0 : note.trim().length > 0));

  return (
    <Sheet visible={mode !== null} onClose={close} title={title} testID="note-sheet">
      <View className="gap-3 pb-2">
        {mode === 'escalate' ? (
          <Text className="text-sm text-text">{copy.status.escalateBody}</Text>
        ) : (
          <Text className="text-xs text-text-muted">{copy.note.help}</Text>
        )}
        {mode !== 'photos' ? (
          <Input
            label={mode === 'escalate' ? copy.status.escalateNote : copy.note.label}
            placeholder={copy.note.placeholder}
            value={note}
            onChangeText={setNote}
            maxLength={DISPUTE_NOTE_MAX}
            multiline
            testID="note-sheet-input"
          />
        ) : null}
        {mode !== 'escalate' ? <EvidencePicker evidence={evidence} testID="note-evidence" /> : null}
        {save.isError ? (
          <Text className="text-sm text-error" testID="note-sheet-error">
            {isOfflineError(save.error) ? copy.common.offline : errorMessage(save.error)}
          </Text>
        ) : null}
        <Button
          label={
            mode === 'escalate'
              ? copy.status.escalateYes
              : mode === 'photos'
                ? copy.note.savePhotos
                : copy.note.save
          }
          onPress={() => save.mutate()}
          disabled={!ready}
          loading={save.isPending}
          testID="note-sheet-save"
        />
      </View>
    </Sheet>
  );
}
