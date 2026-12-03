import type { AdminPermission, KillSwitch } from '@nexa/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ReasonDialog } from '@/components/ReasonDialog';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';

/**
 * Emergency switches. Switching one OFF is the serious direction: reason + typing its name.
 * Switching back on needs a reason only. The server checks the role per switch.
 */
export function KillSwitchesPage() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const switches = useQuery({
    queryKey: queryKeys.killSwitches,
    queryFn: () => adminApi.listKillSwitches(),
  });
  const [pending, setPending] = useState<KillSwitch | null>(null);

  return (
    <>
      <PageHeader
        title="Kill switches"
        description="Stop part of Nexa for everyone in an emergency. Users see the message below until it’s back on."
      />
      {switches.isLoading ? (
        <LoadingRows testId="kill-switches-loading" />
      ) : switches.error ? (
        <ErrorState
          error={switches.error}
          onRetry={() => void switches.refetch()}
          testId="kill-switches-error"
        />
      ) : !switches.data?.data.length ? (
        <EmptyState title="No kill switches" testId="kill-switches-empty" />
      ) : (
        <div className="grid grid-cols-2 gap-4" data-testid="kill-switches">
          {switches.data.data.map((s) => {
            const allowed = hasPermission(me, `kill_switches.${s.key}` as AdminPermission);
            return (
              <Card key={s.key} className="flex flex-col gap-3" data-testid={`ks-${s.key}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-medium text-text">{s.name}</h2>
                    {s.proposed ? <Badge variant="outline">Proposed</Badge> : null}
                  </div>
                  <Badge
                    variant={s.switchedOff ? 'error' : 'success'}
                    data-testid={`ks-${s.key}-state`}>
                    {s.switchedOff ? 'Switched off' : 'Running'}
                  </Badge>
                </div>
                <p className="text-sm text-text-muted">{s.description}</p>
                <p className="rounded-md bg-surface-muted p-3 text-sm text-text">
                  Users see: “{s.userMessage}”
                </p>
                {s.changedBy ? (
                  <p className="text-xs text-text-subtle" data-testid={`ks-${s.key}-changed`}>
                    {s.switchedOff ? 'Switched off' : 'Switched on'} {formatDateTime(s.changedAt)}{' '}
                    by {s.changedBy.name} ({ROLE_LABEL[s.changedBy.role]}): {s.reason}
                  </p>
                ) : null}
                <div className="flex justify-end">
                  {allowed ? (
                    <Button
                      variant={s.switchedOff ? 'primary' : 'destructive'}
                      onClick={() => setPending(s)}
                      data-testid={`ks-${s.key}-toggle`}>
                      {s.switchedOff ? 'Switch back on' : 'Switch off'}
                    </Button>
                  ) : (
                    <span className="text-xs text-text-muted" data-testid={`ks-${s.key}-no-role`}>
                      Your role can’t change this switch.
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {pending ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={
            pending.switchedOff ? `Switch ${pending.name} back on` : `Switch ${pending.name} off`
          }
          description={
            pending.switchedOff
              ? 'Users can use it again straight away.'
              : `${pending.description} Users see: “${pending.userMessage}”`
          }
          confirmLabel={pending.switchedOff ? 'Switch on' : 'Switch off'}
          destructive={!pending.switchedOff}
          typedConfirmation={pending.switchedOff ? undefined : pending.name}
          testId="ks-dialog"
          onConfirm={async (reason) => {
            await adminApi.setKillSwitch(pending.key, {
              switchedOff: !pending.switchedOff,
              reason,
              expectedVersion: pending.version,
            });
            await queryClient.invalidateQueries({ queryKey: queryKeys.killSwitches });
            void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
          }}
          onStale={() => void switches.refetch()}
        />
      ) : null}
    </>
  );
}
