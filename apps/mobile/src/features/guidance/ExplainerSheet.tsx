import type { ExplainerKey } from '@nexa/api-contract';
import { View } from 'react-native';

import { ErrorState, PriceText, Sheet, Skeleton, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { useExplainer } from './use-guidance';

/**
 * A short explainer (R1: "Pay what you want", "Bundles", "Tips and fees"). Words and the
 * worked example (price, fee, what you receive) are the server's.
 */
export function ExplainerSheet({
  explainerKey,
  visible,
  onClose,
}: {
  explainerKey: ExplainerKey;
  visible: boolean;
  onClose: () => void;
}) {
  const explainer = useExplainer(explainerKey, visible);
  const e = explainer.data;
  const testID = `explainer-${explainerKey.replace(/_/g, '-')}`;
  return (
    <Sheet visible={visible} onClose={onClose} title={e?.title} testID={testID}>
      <View className="gap-4 pb-2">
        {explainer.isPending ? (
          <View className="gap-3" testID={`${testID}-loading`}>
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </View>
        ) : !e ? (
          <ErrorState
            variant={isOfflineError(explainer.error) ? 'offline' : 'error'}
            message={errorMessage(explainer.error)}
            onRetry={() => void explainer.refetch()}
            testID={`${testID}-error`}
          />
        ) : (
          <>
            {e.sections.map((s) => (
              <View key={s.heading} className="gap-1">
                <Text variant="label" className="text-text">
                  {s.heading}
                </Text>
                <Text className="text-body text-text-muted">{s.body}</Text>
              </View>
            ))}
            {e.example ? (
              <View className="gap-2 rounded-md bg-surface-muted p-3" testID={`${testID}-example`}>
                <Text variant="overline" className="text-text-muted">
                  {e.example.label}
                </Text>
                <ExampleRow label="They pay" kobo={e.example.price.amountKobo} />
                <ExampleRow label="Nexa fee" kobo={e.example.fee.amountKobo} />
                <ExampleRow label="You receive" kobo={e.example.youReceive.amountKobo} />
              </View>
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

function ExampleRow({ label, kobo }: { label: string; kobo: number }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className="text-body-sm text-text">{label}</Text>
      <PriceText amountKobo={kobo} size="sm" />
    </View>
  );
}
