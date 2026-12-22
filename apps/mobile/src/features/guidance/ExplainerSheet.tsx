import type { ExplainerId } from '@nexa/api-contract';
import { useSegments } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Skeleton, Text } from '@/components';
import { track } from '@/lib/analytics';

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
  // Onboarding Phase 5: which concepts people open, and where (the route, never its ids).
  const screen = useSegments().join('/');
  useEffect(() => {
    if (id) track('explainer_opened', { explainerId: id, screen });
    // Once per opening, not when the route changes under an open sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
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
