import { View } from 'react-native';

import { Button, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { formatLegalDate } from '@/features/legal/use-legal';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useCancelDeletion } from './use-privacy';

/**
 * F13: while the account is in the deletion waiting period (`deletesAt` from the server),
 * Home says when it will be deleted, with Cancel deletion. Signing in alone doesn't cancel.
 */
export function DeletionBanner() {
  const deletesAt = useAuthStore((s) => s.user?.deletesAt ?? null);
  const cancel = useCancelDeletion();
  if (!deletesAt) return null;
  return (
    <View
      className="mx-5 mb-2 gap-2 rounded-md border border-error bg-surface px-3 py-3"
      accessibilityLiveRegion="polite"
      testID="deletion-banner">
      <Text className="text-sm font-display text-text" testID="deletion-banner-text">
        {copy.banner.body(formatLegalDate(deletesAt))}
      </Text>
      {cancel.isError ? (
        <InlineNotice
          tone="error"
          message={isOfflineError(cancel.error) ? copy.export.offline : errorMessage(cancel.error)}
          testID="deletion-banner-error"
        />
      ) : null}
      <Button
        label={copy.banner.cancel}
        size="sm"
        variant="secondary"
        className="self-start"
        loading={cancel.isPending}
        onPress={() =>
          cancel.mutate(undefined, {
            onSuccess: () => toast.show(copy.banner.cancelled, 'success'),
          })
        }
        testID="deletion-banner-cancel"
      />
    </View>
  );
}
