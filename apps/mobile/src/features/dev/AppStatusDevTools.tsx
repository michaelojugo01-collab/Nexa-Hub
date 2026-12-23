import { Card, Text } from '@/components';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useMockControl } from '@/mocks/mock-control';

import { Toggle } from './Toggle';

/** Long enough to see the page; then it opens by itself, because the page covers this switch too. */
const OPEN_AGAIN_MS = 20_000;

function closeFor(patch: { maintenance?: boolean; minimumVersion?: string }) {
  const { set } = useMockControl.getState();
  const ask = () => void queryClient.invalidateQueries({ queryKey: queryKeys.appStatus });
  set(patch);
  ask();
  setTimeout(() => {
    set({ maintenance: false, minimumVersion: null });
    ask();
  }, OPEN_AGAIN_MS);
}

/** Maintenance and forced updates, as the server would switch them. */
export function AppStatusDevTools() {
  const { maintenance, minimumVersion } = useMockControl();
  return (
    <Card flush className="px-4">
      <Text className="pt-3 font-display text-subheading text-text">Maintenance and updates</Text>
      <Toggle
        title="Maintenance"
        subtitle="Closed for 20 seconds, then open again"
        value={maintenance}
        onChange={(on) => on && closeFor({ maintenance: true })}
        testID="dev-maintenance"
      />
      <Toggle
        title="This version is too old"
        subtitle="The update page for 20 seconds"
        value={!!minimumVersion}
        onChange={(on) => on && closeFor({ minimumVersion: '999.0.0' })}
        testID="dev-update-required"
      />
    </Card>
  );
}
