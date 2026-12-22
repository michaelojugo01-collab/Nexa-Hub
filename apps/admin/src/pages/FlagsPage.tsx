import type { AdminFlag } from '@nexa/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ReasonDialog } from '@/components/ReasonDialog';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';

/** Release-module flags. The app reads them from GET /v1/flags (a Dev override still wins). */
export function FlagsPage() {
  const me = useMe().data;
  const canEdit = hasPermission(me, 'flags.edit');
  const queryClient = useQueryClient();
  const flags = useQuery({ queryKey: queryKeys.flags, queryFn: () => adminApi.listFlags() });
  const [pending, setPending] = useState<AdminFlag | null>(null);

  return (
    <>
      <PageHeader
        title="Feature flags"
        description={
          canEdit
            ? 'Turn release modules on or off for everyone. Each change needs a reason.'
            : 'Your role can see the flags but not change them.'
        }
      />
      {flags.isLoading ? (
        <LoadingRows testId="flags-loading" />
      ) : flags.error ? (
        <ErrorState error={flags.error} onRetry={() => void flags.refetch()} testId="flags-error" />
      ) : !flags.data?.data.length ? (
        <EmptyState title="No flags" testId="flags-empty" />
      ) : (
        <Card className="divide-y divide-border p-0" data-testid="flags-list">
          {flags.data.data.map((f) => (
            <div key={f.key} className="flex items-center justify-between gap-4 p-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">{f.name}</span>
                  <Badge variant="outline">{f.module}</Badge>
                  <code className="text-xs text-text-muted">{f.key}</code>
                </div>
                <p className="text-sm text-text-muted">{f.description}</p>
                {f.updatedBy ? (
                  <p className="text-xs text-text-subtle">
                    Last changed {formatDateTime(f.updatedAt)} by {f.updatedBy.name}
                  </p>
                ) : null}
              </div>
              <Switch
                checked={f.enabled}
                disabled={!canEdit}
                onCheckedChange={() => setPending(f)}
                aria-label={`${f.name}: ${f.enabled ? 'on' : 'off'}`}
                data-testid={`flag-${f.key}`}
              />
            </div>
          ))}
        </Card>
      )}
      {pending ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={`Turn ${pending.name} ${pending.enabled ? 'off' : 'on'}`}
          description={`This changes the app for everyone within about 5 minutes.`}
          confirmLabel={pending.enabled ? 'Turn off' : 'Turn on'}
          testId="flag-dialog"
          onConfirm={async (reason) => {
            await adminApi.updateFlag(pending.key, {
              enabled: !pending.enabled,
              reason,
              expectedVersion: pending.version,
            });
            await queryClient.invalidateQueries({ queryKey: queryKeys.flags });
            // Some sections follow a flag (Student checks, Campuses).
            void queryClient.invalidateQueries({ queryKey: queryKeys.me });
            void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
          }}
          onStale={() => void flags.refetch()}
        />
      ) : null}
    </>
  );
}
