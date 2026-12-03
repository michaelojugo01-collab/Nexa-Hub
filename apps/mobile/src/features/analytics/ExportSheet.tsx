import { useMutation } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { downloadExport, shareExport } from './export-file';
import { useRangeQuery } from './range-store';

/** CSV of the chosen range: one row per day, money exact, behaviour marked "estimated". */
export function ExportSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const range = useRangeQuery();
  const run = useMutation({
    mutationFn: async () => {
      const file = await api.createAnalyticsExport({
        range: range.range,
        from: range.from,
        to: range.to,
        format: 'csv',
      });
      const uri = await downloadExport(file);
      await shareExport(uri, file);
    },
    onSuccess: onClose,
    onError: (error) => toast.show(errorMessage(error, 'Couldn’t export. Try again.'), 'error'),
  });
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Export as CSV"
      testID="analytics-export-sheet">
      <View className="gap-4">
        <Text className="text-sm text-text-muted">
          One row per day for the range you chose: sales, fees, refunds and earnings (exact, the
          same as your statement) and views and conversion (estimated). Buyers aren’t included.
        </Text>
        <Button
          label="Export and share"
          onPress={() => run.mutate()}
          loading={run.isPending}
          fullWidth
          testID="analytics-export-run"
        />
      </View>
    </Sheet>
  );
}
