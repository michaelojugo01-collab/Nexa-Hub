import type { AdminTipMessage, TipMessageStatus } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

/**
 * R1: tip messages a seller reported. Hiding removes the message from the seller's tip and
 * Top supporters; keeping leaves it. The tip itself (the money) never changes here.
 */

const PAGE_SIZE = 25;
const FILTERS = ['status'] as const;

export const TIP_MESSAGE_STATUS: Record<TipMessageStatus, string> = {
  open: 'Waiting',
  hidden: 'Hidden',
  kept: 'Kept',
};

type Decision = { row: AdminTipMessage; action: 'hide' | 'keep' };

const h = createColumnHelper<typeof tableKitFeatures, AdminTipMessage>();

export function TipMessagesPage() {
  const url = useUrlState(FILTERS);
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<Decision | null>(null);
  const status = (url.values.status || 'open') as TipMessageStatus;
  const query = { status, cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.tipMessages(query),
    queryFn: ({ signal }) => adminApi.listTipMessages(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const decide = useMutation({
    mutationFn: ({ row, action, reason }: Decision & { reason: string }) =>
      adminApi.decideTipMessage(row.id, action, { reason, expectedVersion: row.version }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'tip-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  const columns = [
    h.accessor('message', {
      header: 'Message',
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex max-w-md flex-col">
          <span className="whitespace-pre-wrap" data-testid={`tip-message-${row.original.id}-text`}>
            {row.original.message}
          </span>
          <span className="text-xs text-text-muted">
            From {row.original.supporterFirstName} · {formatKobo(row.original.amount.amountKobo)}
          </span>
        </div>
      ),
    }),
    h.accessor((r) => r.seller.storeName, { id: 'store', header: 'Store (reported by)' }),
    h.accessor((r) => r.reportDetail ?? '—', { id: 'detail', header: 'Seller’s note' }),
    h.accessor('reportedAt', {
      id: 'reported',
      header: 'Reported',
      cell: ({ getValue }) => formatDateTime(getValue()),
    }),
    h.accessor('status', {
      header: 'Status',
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <Badge
            variant={row.original.status === 'open' ? 'warning' : 'neutral'}
            data-testid={`tip-message-${row.original.id}-status`}>
            {TIP_MESSAGE_STATUS[row.original.status]}
          </Badge>
          {row.original.decision ? (
            <span className="text-xs text-text-muted">by {row.original.decision.by}</span>
          ) : null}
        </div>
      ),
    }),
    h.display({
      id: 'actions',
      header: '',
      enableHiding: false,
      cell: ({ row }) =>
        row.original.can.decide ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setDecision({ row: row.original, action: 'hide' })}
              data-testid={`tip-message-${row.original.id}-hide`}>
              Hide
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDecision({ row: row.original, action: 'keep' })}
              data-testid={`tip-message-${row.original.id}-keep`}>
              Keep
            </Button>
          </div>
        ) : null,
    }),
  ];

  return (
    <>
      <Link to="/moderation" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Moderation
      </Link>
      <PageHeader
        title="Tip messages"
        description="Messages on tips that a seller reported. Hiding a message never changes the tip."
      />
      <DataTable
        testId="tip-messages-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(r) => r.id}
        isLoading={list.isLoading}
        isFetching={list.isFetching && !list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        total={undefined}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!list.data?.nextCursor}
        onNext={() => list.data?.nextCursor && url.nextPage(list.data.nextCursor)}
        onPrev={url.prevPage}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={false}
        emptyTitle={status === 'open' ? 'Nothing waiting' : 'Nothing here yet'}
        emptyBody={status === 'open' ? 'Reported tip messages appear here.' : undefined}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="tip-messages-status">Status</Label>
            <Select
              id="tip-messages-status"
              value={status}
              onChange={(e) =>
                url.update({ status: e.target.value === 'open' ? null : e.target.value })
              }
              data-testid="tip-messages-filter-status">
              {(Object.keys(TIP_MESSAGE_STATUS) as TipMessageStatus[]).map((s) => (
                <option key={s} value={s}>
                  {TIP_MESSAGE_STATUS[s]}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <ReasonDialog
        open={!!decision}
        onOpenChange={(open) => !open && setDecision(null)}
        title={decision?.action === 'hide' ? 'Hide this message' : 'Keep this message'}
        description={
          decision?.action === 'hide'
            ? 'The message disappears from the tip for the seller and the supporter. The tip stays.'
            : 'The message stays. The seller sees that the report was reviewed.'
        }
        confirmLabel={decision?.action === 'hide' ? 'Hide message' : 'Keep message'}
        destructive={decision?.action === 'hide'}
        onConfirm={(reason) => decide.mutateAsync({ ...decision!, reason })}
        onStale={() => void list.refetch()}
        testId="tip-message-dialog">
        {decision ? (
          <blockquote className="rounded-md border border-border p-3 text-sm">
            {decision.row.message}
          </blockquote>
        ) : null}
      </ReasonDialog>
    </>
  );
}
