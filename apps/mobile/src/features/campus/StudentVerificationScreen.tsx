import type { StudentVerification } from '@nexa/api-contract';
import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import {
  Button,
  Card,
  ErrorState,
  ListItem,
  PendingPulse,
  Screen,
  Skeleton,
  SuccessMark,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { InfoButton } from '@/features/guidance/InfoButton';
import { formatLegalDate } from '@/features/legal/use-legal';
import { isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { CampusUnavailable } from './CampusUnavailable';
import { campusCopy } from './copy';
import { StudentBadge } from './StudentBadge';
import { useStudentVerification } from './use-student-verification';

const copy = campusCopy.verify;
const openMarketplace = () => router.push('/student-marketplace');

/** /account/student-verification — the status, dates and choices exactly as the server sends them. */
export function StudentVerificationScreen() {
  const on = useFeatureFlag('studentMarketplace');
  const check = useStudentVerification();
  const v = check.data;
  const header = (
    <Stack.Screen
      options={{
        title: copy.title,
        headerRight: () => (
          <InfoButton explainer="student_badge" testID="student-verification-info" />
        ),
      }}
    />
  );

  if (!on) {
    return (
      <>
        <Stack.Screen options={{ title: copy.title }} />
        <CampusUnavailable bar={false} />
      </>
    );
  }
  if (!v) {
    const offline = isOfflineError(check.error);
    return (
      <Screen edges={['bottom']} testID="student-verification">
        {header}
        {check.isError ? (
          <ErrorState
            error={check.error}
            variant={offline ? 'offline' : undefined}
            message={offline ? undefined : check.error.message}
            onRetry={() => void check.refetch()}
            retrying={check.isRefetching}
            testID="student-verification-error"
          />
        ) : (
          <View className="gap-3 pt-4" testID="student-verification-loading">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </View>
        )}
      </Screen>
    );
  }

  const footer =
    v.status === 'verified' ? (
      <Button label={copy.open} onPress={openMarketplace} testID="student-verification-open" />
    ) : v.status === 'pending' ? (
      <Button
        label={copy.refresh}
        variant="secondary"
        loading={check.isRefetching}
        onPress={() => void check.refetch()}
        testID="student-verification-refresh"
      />
    ) : undefined;

  return (
    <Screen scroll edges={['bottom']} footer={footer} testID="student-verification">
      {header}
      <View className="gap-6 pt-4">
        {v.status === 'verified' ? <Verified v={v} /> : null}
        {v.status === 'pending' ? <Pending v={v} /> : null}
        {v.status === 'rejected' ? (
          <Card className="gap-1 border-error bg-error-bg" testID="student-verification-rejected">
            <Text className="font-display text-subheading text-text">{copy.rejected}</Text>
            {v.rejection ? (
              <Text className="text-body-sm text-text">{v.rejection.message}</Text>
            ) : null}
          </Card>
        ) : null}
        {v.status === 'expired' ? (
          <InlineNotice
            tone="warning"
            message={copy.expired}
            testID="student-verification-expired"
          />
        ) : null}
        {v.status === 'not_started' ? (
          <Text className="text-body text-text-muted">{copy.intro}</Text>
        ) : null}
        {v.can.startEmail || v.can.uploadId ? <Methods v={v} /> : null}
        <Text className="text-caption text-text-muted" testID="student-verification-privacy">
          {v.privacyNote}
        </Text>
      </View>
    </Screen>
  );
}

function Methods({ v }: { v: StudentVerification }) {
  return (
    <View className="gap-2" testID="student-verification-methods">
      <Text accessibilityRole="header" className="font-display text-subheading text-text">
        {v.can.renew ? copy.renewTitle : copy.method}
      </Text>
      <Card flush className="px-5">
        {v.can.startEmail ? (
          <ListItem
            icon="mail-outline"
            title={copy.email}
            subtitle={copy.emailBody}
            onPress={() => router.push('/account/student-verification/email')}
            last={!v.can.uploadId}
            testID="student-verification-email"
          />
        ) : null}
        {v.can.uploadId ? (
          <ListItem
            icon="card-outline"
            title={copy.id}
            subtitle={copy.idBody}
            onPress={() => router.push('/account/student-verification/id')}
            last
            testID="student-verification-id"
          />
        ) : null}
      </Card>
    </View>
  );
}

function Verified({ v }: { v: StudentVerification }) {
  return (
    <View className="items-center gap-3 pt-4" testID="student-verification-verified">
      <SuccessMark />
      <Text accessibilityRole="header" className="text-center font-display text-title text-text">
        {copy.verified}
      </Text>
      {v.badge ? <StudentBadge badge={v.badge} testID="student-verification-badge" /> : null}
      {v.expiresAt ? (
        <Text className="text-center text-body-sm text-text-muted">
          {copy.until(formatLegalDate(v.expiresAt))}
        </Text>
      ) : null}
      {v.maskedEmail ? (
        <Text className="text-center text-caption text-text-muted">{v.maskedEmail}</Text>
      ) : null}
      {v.can.renew ? (
        <InlineNotice tone="info" message={copy.renew} testID="student-verification-renew" />
      ) : null}
    </View>
  );
}

function Pending({ v }: { v: StudentVerification }) {
  return (
    <View className="items-center gap-3 pt-4" testID="student-verification-pending">
      <PendingPulse icon="school-outline" />
      <Text accessibilityRole="header" className="text-center font-display text-title text-text">
        {copy.pending}
      </Text>
      <Text className="text-center text-body-sm text-text-muted">
        {v.expectedBy ? copy.pendingBody(formatLegalDate(v.expectedBy)) : copy.pendingNoDate}
      </Text>
      <Text className="text-center text-caption text-text-muted">
        {[v.campus?.name, v.submittedAt ? copy.sent(formatLegalDate(v.submittedAt)) : null]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </View>
  );
}
