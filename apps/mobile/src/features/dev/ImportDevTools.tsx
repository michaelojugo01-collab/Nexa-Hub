import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockImports } from '@/lib/api/client';
import { config } from '@/lib/config';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/**
 * R2 imports: the three flags, the job speed and what the mock "sent" (nothing leaves the
 * mock: no real emails). Dev settings only.
 */
export function ImportDevTools() {
  return (
    <Card flush className="px-4" testID="dev-import-tools">
      <Text className="pt-3 text-sm font-display text-text">Imports (R2)</Text>
      <FlagToggle
        flag="imports"
        title="Flag: imports"
        subtitle="CSV product import (off by default)"
      />
      <FlagToggle
        flag="importCustomers"
        title="Flag: import customers"
        subtitle="Customer list with consent (needs imports)"
      />
      <FlagToggle
        flag="importInvites"
        title="Flag: invite customers"
        subtitle="One invite email per list (off at first launch)"
      />
      <View className="flex-row flex-wrap gap-2 py-3">
        <Button
          label="Slow job (60 s)"
          variant="secondary"
          size="sm"
          onPress={() => {
            if (mockImports) mockImports.jobMs = 60_000;
            toast.show('Imports now take 60 s', 'success');
          }}
          testID="dev-import-slow"
        />
        <Button
          label={`Normal job (${config.mockDelayMs * 10} ms)`}
          variant="secondary"
          size="sm"
          onPress={() => {
            if (mockImports) mockImports.jobMs = config.mockDelayMs * 10;
            toast.show('Imports back to normal', 'success');
          }}
          testID="dev-import-normal"
        />
        <Button
          label="Invite emails sent"
          variant="secondary"
          size="sm"
          onPress={() => {
            const sent = mockImports?.sentEmails() ?? [];
            toast.show(
              sent.length
                ? `${sent.length} recorded (${sent.filter((s) => s.bounced).length} bounced)`
                : 'No invite emails recorded',
              'info',
            );
          }}
          testID="dev-import-sent"
        />
      </View>
    </Card>
  );
}
