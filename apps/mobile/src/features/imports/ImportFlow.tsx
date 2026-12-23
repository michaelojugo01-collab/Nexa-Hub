import type { ImportKind } from '@nexa/api-contract';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { EmptyState, Screen, StepProgress } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';

/** The header of every import step: back, title and "Step n of 4". */
export function ImportFlowHeader({
  kind,
  step,
  title,
  testID,
}: {
  kind: ImportKind;
  /** 1-based; null hides the steps (running, report). */
  step: number | null;
  title: string;
  testID: string;
}) {
  const steps = copy.steps[kind];
  return (
    <View>
      <ItemHeader title={title} testID={`${testID}-header`} />
      {step ? (
        <StepProgress
          step={step}
          total={steps.length}
          label={steps[step - 1]}
          className="px-5 pt-3"
          testID={`${testID}-steps`}
        />
      ) : null}
    </View>
  );
}

/**
 * R2 is dark behind `imports` (customers behind `importCustomers`). With the flag off a deep
 * link lands here; the server refuses too (FEATURE_OFF).
 */
export function ImportsGate({
  kind = 'products',
  also = true,
  children,
}: {
  kind?: ImportKind;
  /** A further flag the screen needs (the invite: `importInvites`). */
  also?: boolean;
  children: ReactNode;
}) {
  const imports = useFeatureFlag('imports');
  const customers = useFeatureFlag('importCustomers');
  if (imports && also && (kind === 'products' || customers)) return <>{children}</>;
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="imports-off">
      <ItemHeader title={copy.off.title} testID="imports-off-header" />
      <View className="px-5">
        <EmptyState
          icon="cloud-upload-outline"
          title={copy.off.title}
          description={copy.off.body}
          testID="imports-off-empty"
        />
      </View>
    </Screen>
  );
}
