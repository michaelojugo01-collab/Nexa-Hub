import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import { Badge, Card, ErrorState, ListItem, Screen, Skeleton } from '@/components';
import { isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { formatLegalDate, useLegalDocuments } from './use-legal';

/** Profile → Legal: every document, its version, and what this user accepted (server data). */
export function LegalScreen() {
  const docs = useLegalDocuments();
  return (
    <Screen scroll edges={['bottom']} testID="legal-screen">
      <Stack.Screen options={{ title: copy.list.title }} />
      {!docs.data ? (
        docs.isError ? (
          <ErrorState
            variant={isOfflineError(docs.error) ? 'offline' : 'error'}
            message={isOfflineError(docs.error) ? undefined : copy.list.error}
            onRetry={() => void docs.refetch()}
            retrying={docs.isRefetching}
            testID="legal-list-error"
          />
        ) : (
          <View className="gap-3 pt-4" testID="legal-list-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </View>
        )
      ) : (
        <Card flush className="mt-4 px-4" testID="legal-list">
          {docs.data.data.map((d, i) => (
            <View key={d.id}>
              <ListItem
                icon="document-text-outline"
                title={d.title}
                subtitle={
                  d.acceptedVersion && d.acceptedAt
                    ? copy.list.accepted(d.acceptedVersion, formatLegalDate(d.acceptedAt))
                    : copy.list.notAccepted
                }
                onPress={() => router.push({ pathname: '/legal/[id]', params: { id: d.id } })}
                testID={`legal-list-${d.id}`}
                last={i === docs.data.data.length - 1}
              />
              {d.draft ? (
                <Badge
                  label={copy.draftBanner}
                  variant="warning"
                  className="mb-2 self-start"
                  testID={`legal-list-${d.id}-draft`}
                />
              ) : null}
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
