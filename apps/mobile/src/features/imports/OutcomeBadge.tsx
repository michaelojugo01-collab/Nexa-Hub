import type { ImportOutcome, ImportStatus } from '@nexa/api-contract';

import { Badge } from '@/components';

import { copy } from './copy';

/** A row's outcome: icon and words, never colour alone. */
export function OutcomeBadge({ outcome, testID }: { outcome: ImportOutcome; testID?: string }) {
  return outcome === 'imported' ? (
    <Badge label={copy.outcome.imported} variant="success" testID={testID} />
  ) : outcome === 'needs_attention' ? (
    <Badge label={copy.outcome.needs_attention} variant="warning" testID={testID} />
  ) : (
    <Badge
      label={copy.outcome.skipped}
      variant="neutral"
      icon="remove-circle-outline"
      testID={testID}
    />
  );
}

/** An import's status, as the server sent it. */
export function ImportStatusBadge({ status, testID }: { status: ImportStatus; testID?: string }) {
  const variant =
    status === 'completed'
      ? 'success'
      : status === 'failed'
        ? 'error'
        : status === 'running' || status === 'ready_for_review'
          ? 'info'
          : 'neutral';
  return (
    <Badge
      label={copy.status[status]}
      variant={variant}
      icon={status === 'cancelled' ? 'close-circle-outline' : undefined}
      testID={testID}
    />
  );
}
