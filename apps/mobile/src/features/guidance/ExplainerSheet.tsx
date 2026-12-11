import type { ExplainerId } from '@nexa/api-contract';
import { View } from 'react-native';

import { Button, Sheet, Skeleton, Text } from '@/components';

import { guidanceCopy as copy } from './copy';
import { useExplainer } from './use-explainers';

/**
 * A concept explainer ("i" button): the server's title and paragraphs in a small sheet.
 * Written once on the server and reused everywhere the concept appears.
 */
export function ExplainerSheet({
  id,
  onClose,
  testID = 'explainer-sheet',
}: {
  id: ExplainerId | null;
  onClose: () => void;
  testID?: string;
}) {
  const { explainer, isPending } = useExplainer(id);
  return (
    <Sheet visible={!!id} onClose={onClose} title={explainer?.title} testID={testID}>
      <View className="gap-3 pb-2">
        {explainer ? (
          explainer.paragraphs.map((p, i) => (
            <Text key={i} variant="body" testID={`${testID}-p${i}`}>
              {p}
            </Text>
          ))
        ) : isPending ? (
          <View className="gap-2" testID={`${testID}-loading`}>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </View>
        ) : (
          <Text variant="body" className="text-text-muted" testID={`${testID}-error`}>
            {copy.unavailable}
          </Text>
        )}
        <Button
          label={copy.gotIt}
          variant="secondary"
          onPress={onClose}
          testID={`${testID}-close`}
        />
      </View>
    </Sheet>
  );
}
