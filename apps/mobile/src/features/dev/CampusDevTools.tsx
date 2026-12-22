import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockCampus } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

/**
 * R7 tools (Dev settings, mock only; the flag is with the search tools): deciding a pending student ID like the admin
 * team would, and running this person's yearly student check out.
 */
export function CampusDevTools({ userId }: { userId: string }) {
  const pending = useQuery({
    queryKey: ['dev', 'student-checks'],
    queryFn: () => mockCampus!.devPending(),
    enabled: !!mockCampus,
    staleTime: 0,
  });
  if (!mockCampus) return null;

  async function after(done: boolean, message: string, nothing: string) {
    await pending.refetch();
    await queryClient.invalidateQueries({ queryKey: queryKeys.campus });
    toast.show(done ? message : nothing, done ? 'success' : 'error');
  }

  return (
    <Card flush className="px-4" testID="dev-campus">
      <Text className="pt-3 font-display text-sm text-text">Student marketplace (R7)</Text>
      <View className="gap-3 py-3">
        {(pending.data ?? []).map((p) => (
          <View key={p.id} className="gap-2" testID={`dev-student-${p.userId}`}>
            <Text className="text-body-sm text-text">Student ID waiting: {p.name}</Text>
            <View className="flex-row gap-2">
              {(['approve', 'reject'] as const).map((outcome) => (
                <Button
                  key={outcome}
                  label={outcome === 'approve' ? 'Approve' : 'Reject'}
                  size="sm"
                  variant="secondary"
                  onPress={async () =>
                    after(
                      await mockCampus!.devDecide(p.id, outcome),
                      outcome === 'approve' ? 'Approved' : 'Rejected',
                      'Already decided',
                    )
                  }
                  testID={`dev-student-${outcome}-${p.userId}`}
                />
              ))}
            </View>
          </View>
        ))}
        <Button
          label="Run out my student check"
          size="sm"
          variant="secondary"
          onPress={async () =>
            after(
              await mockCampus!.devExpire(userId),
              'Your student check has run out',
              'You aren’t verified as a student',
            )
          }
          testID="dev-student-expire"
        />
      </View>
    </Card>
  );
}
