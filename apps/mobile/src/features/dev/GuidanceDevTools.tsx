import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { api, mockOnboarding } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useGuidance } from '@/lib/guidance/store';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/** Onboarding Phase 4: run the lifecycle nudges now, and start tips over on this phone. */
export function GuidanceDevTools() {
  if (!mockOnboarding) return null;
  return (
    <Card flush className="px-4" testID="dev-guidance-tools">
      <Text className="pt-3 text-sm font-display text-text">Onboarding guidance (Phase 4)</Text>
      <Text className="pt-2 text-xs text-text-muted">
        Nudges run on a schedule on the real server (day 1 and 3 for a draft, day 2 with no store).
        Here they run when you tap.
      </Text>
      <FlagToggle
        flag="memberships"
        title="Flag: Memberships"
        subtitle="R3: shows its announcement card on Messages"
      />
      <FlagToggle
        flag="tips"
        title="Flag: Tips"
        subtitle="R1: shows its announcement card on the Store tab"
      />
      <View className="flex-row flex-wrap gap-2 py-3">
        <Button
          label="Run nudges now"
          size="sm"
          variant="secondary"
          onPress={async () => {
            const { sent } = await mockOnboarding!.runNudges();
            await queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
            toast.show(`Nudges sent: ${sent}`, 'success');
          }}
          testID="dev-run-nudges"
        />
        <Button
          label="Reset tips on this phone"
          size="sm"
          variant="secondary"
          onPress={async () => {
            useGuidance.getState().resetLocal();
            const { tips } = await api.getExplainers();
            const o = await api.updateOnboarding({
              restore: [...tips.map((t) => `tip:${t.id}`), 'sheet:how-buying-works'],
            });
            queryClient.setQueryData(queryKeys.onboarding, o);
            toast.show('Tips and the buying sheet will show again', 'success');
          }}
          testID="dev-reset-guidance"
        />
      </View>
    </Card>
  );
}
