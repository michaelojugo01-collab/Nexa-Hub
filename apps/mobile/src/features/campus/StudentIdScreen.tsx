import type { Campus, StudentIdUploadStart } from '@nexa/api-contract';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Screen, StepProgress, Text } from '@/components';
import { useSecureScreen } from '@/features/library/use-secure-screen';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { DocumentPickControls, useDocumentPick } from '@/features/verification/use-document-pick';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { AdultQuestion } from './AdultQuestion';
import { CampusList } from './CampusPickerScreen';
import { CampusUnavailable } from './CampusUnavailable';
import { campusCopy } from './copy';
import { uploadStudentDocument, useSubmitStudentId } from './use-student-verification';

const copy = campusCopy.id;

/** /account/student-verification/id — the campus, then a photo of the ID for our team. */
export function StudentIdScreen() {
  const on = useFeatureFlag('studentMarketplace');
  const [campus, setCampus] = useState<Campus | null>(null);

  if (!on) {
    return (
      <>
        <Stack.Screen options={{ title: copy.title }} />
        <CampusUnavailable bar={false} />
      </>
    );
  }
  if (!campus) {
    return (
      <Screen padded={false} edges={['bottom']} testID="student-id-campus">
        <Stack.Screen options={{ title: copy.title }} />
        <StepProgress step={1} total={2} label={copy.steps[0]} className="px-5 pb-3 pt-4" />
        <CampusList note={copy.note} selectedId={null} onPick={setCampus} />
      </Screen>
    );
  }
  return <IdStep campus={campus} onChangeCampus={() => setCampus(null)} />;
}

function IdStep({ campus, onChangeCampus }: { campus: Campus; onChangeCampus: () => void }) {
  useSecureScreen('nexa-student-id', copy.secureNotice);
  const [front, setFront] = useState<string | null>(null);
  const [letter, setLetter] = useState<string | null>(null);
  const [adult, setAdult] = useState<boolean | null>(null);
  const [tried, setTried] = useState(false);
  const submit = useSubmitStudentId();

  const send = () => {
    setTried(true);
    if (!front || adult === null) return;
    submit.mutate(
      {
        campusId: campus.id,
        frontUploadId: front,
        ...(letter ? { admissionLetterUploadId: letter } : {}),
        adult,
      },
      { onSuccess: () => router.back() },
    );
  };

  return (
    <Screen
      scroll
      edges={['bottom']}
      footer={
        <Button
          label={copy.send}
          onPress={send}
          loading={submit.isPending}
          testID="student-id-send"
        />
      }
      testID="student-id">
      <Stack.Screen options={{ title: copy.title }} />
      <View className="gap-6 pt-4">
        <StepProgress step={2} total={2} label={copy.steps[1]} />
        <Card className="flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="font-display text-label uppercase text-text-muted">{copy.campus}</Text>
            <Text className="text-body text-text" testID="student-id-campus-name">
              {campus.name}
            </Text>
          </View>
          <Button
            label={copy.change}
            size="sm"
            variant="ghost"
            onPress={onChangeCampus}
            testID="student-id-change-campus"
          />
        </Card>
        <StudentDocument
          kind="student_id_front"
          title={copy.front}
          body={copy.frontBody}
          added={!!front}
          onUploaded={setFront}
          error={tried && !front ? copy.missingFront : undefined}
        />
        <StudentDocument
          kind="admission_letter"
          title={copy.letter}
          body={copy.letterBody}
          optional
          added={!!letter}
          onUploaded={setLetter}
        />
        <AdultQuestion
          value={adult}
          onChange={setAdult}
          error={tried && adult === null ? campusCopy.adult.missing : undefined}
        />
        {submit.isError ? (
          <InlineNotice
            tone="error"
            message={isOfflineError(submit.error) ? campusCopy.offline : errorMessage(submit.error)}
            testID="student-id-notice"
          />
        ) : null}
      </View>
    </Screen>
  );
}

function StudentDocument({
  kind,
  title,
  body,
  optional = false,
  added,
  onUploaded,
  error,
}: {
  kind: StudentIdUploadStart['kind'];
  title: string;
  body: string;
  optional?: boolean;
  added: boolean;
  onUploaded: (uploadId: string) => void;
  error?: string;
}) {
  const pick = useDocumentPick(async (file, onProgress) =>
    onUploaded(await uploadStudentDocument(kind, file, onProgress)),
  );
  const testID = `student-doc-${kind}`;
  return (
    <Card className="gap-2" testID={testID}>
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 font-display text-subheading text-text">{title}</Text>
        {added ? (
          <Badge label={copy.added} variant="success" testID={`${testID}-added`} />
        ) : optional ? (
          <Badge label={copy.optional} />
        ) : null}
      </View>
      <Text className="text-body-sm text-text-muted">{body}</Text>
      {error ? <Text className="text-body-sm text-error">{error}</Text> : null}
      <DocumentPickControls pick={pick} testID={testID} />
    </Card>
  );
}
