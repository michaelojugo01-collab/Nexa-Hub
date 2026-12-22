import { zodResolver } from '@hookform/resolvers/zod';
import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  type FeaturedPlacement,
  type FeaturedQuery,
  type FeaturedSlot,
  type FeaturedSlotStatus,
} from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 50;
const STATUS_LABEL: Record<FeaturedSlotStatus, string> = {
  live: 'Live',
  scheduled: 'Scheduled',
  ended: 'Ended',
  removed: 'Removed',
};
const STATUS_VARIANT: Record<FeaturedSlotStatus, 'success' | 'neutral' | 'outline' | 'error'> = {
  live: 'success',
  scheduled: 'neutral',
  ended: 'outline',
  removed: 'error',
};

/** A Lagos wall-clock time from a datetime-local input → an instant for the server. */
const lagosInstant = (local: string) => (local ? `${local}:00+01:00` : '');

const PLACEMENT_LABEL: Record<FeaturedPlacement, string> = {
  home_row: 'Home row',
  feed: 'For You feed',
};

/**
 * F12 Part C: the Featured row on Home. R10: the same slots also place an item in the For You
 * feed (`placement: feed`, fixed positions from the server, a product or a collection). Always
 * labelled "Featured" in the app.
 */
export function FeaturedPage() {
  const url = useUrlState(['status', 'placement'] as const);
  const placement = (url.values.placement || 'home_row') as FeaturedPlacement;
  const me = useMe().data;
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<FeaturedSlot | null>(null);
  const query: FeaturedQuery = {
    status: (url.values.status || undefined) as FeaturedSlotStatus | undefined,
    placement,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.featured(query),
    queryFn: ({ signal }) => adminApi.listFeatured(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'featured'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };
  const remove = useMutation({
    mutationFn: (v: { slot: FeaturedSlot; reason: string }) =>
      adminApi.removeFeatured(v.slot.id, { reason: v.reason, expectedVersion: v.slot.version }),
    onSuccess: refresh,
  });

  const h = createColumnHelper<typeof tableKitFeatures, FeaturedSlot>();
  const columns = [
    h.accessor('position', { header: 'Position', enableHiding: false }),
    h.accessor((s) => s.product.title, {
      id: 'product',
      header: 'Item',
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-medium">{row.original.product.title}</span>
          <span className="text-xs text-text-muted">
            {row.original.itemKind === 'collection' ? 'Collection' : row.original.product.storeName}
          </span>
        </div>
      ),
    }),
    h.accessor('status', {
      header: 'Status',
      cell: ({ row }) => (
        <span className="flex flex-col gap-1" data-testid={`featured-status-${row.original.id}`}>
          <Badge variant={STATUS_VARIANT[row.original.status]}>
            {STATUS_LABEL[row.original.status]}
          </Badge>
          {row.original.hiddenReason ? (
            <span className="text-xs text-warning">Not shown: {row.original.hiddenReason}</span>
          ) : null}
        </span>
      ),
    }),
    h.accessor('startsAt', { header: 'From', cell: ({ getValue }) => formatDateTime(getValue()) }),
    h.accessor('endsAt', { header: 'Until', cell: ({ getValue }) => formatDateTime(getValue()) }),
    h.accessor((s) => s.createdBy.name, { id: 'createdBy', header: 'Added by' }),
    h.display({
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.can.remove ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              setRemoving(row.original);
            }}
            data-testid={`featured-remove-${row.original.id}`}>
            Remove
          </Button>
        ) : row.original.removedReason ? (
          <span className="text-xs text-text-muted">
            Removed by {row.original.removedBy?.name}: {row.original.removedReason}
          </span>
        ) : null,
    }),
  ];

  return (
    <>
      <PageHeader
        title="Featured"
        description={
          placement === 'feed'
            ? `Featured places in the For You feed: positions ${(list.data?.feedPositions ?? []).join(', ')}, at most ${list.data?.maxDays ?? 30} days each. A product or a collection; always labelled Featured, never counted towards a seller's limit. An item that stops being live drops out by itself.`
            : `The Featured row on Home: ${list.data?.positions ?? 6} positions, at most ${list.data?.maxDays ?? 30} days per product. Only public, live products; a product that stops being live, or whose seller is suspended, drops out by itself.`
        }
        actions={
          hasPermission(me, 'featured.edit') ? (
            <Button onClick={() => setAdding(true)} data-testid="featured-add">
              <Plus aria-hidden className="h-4 w-4" />{' '}
              {placement === 'feed' ? 'Feature in the feed' : 'Feature a product'}
            </Button>
          ) : null
        }
      />
      <DataTable
        testId="featured-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(s) => s.id}
        isLoading={list.isLoading}
        isFetching={list.isFetching && !list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        total={list.data?.total}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!list.data?.nextCursor}
        onNext={() => list.data?.nextCursor && url.nextPage(list.data.nextCursor)}
        onPrev={url.prevPage}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={!!url.values.status}
        emptyTitle="Nothing featured"
        onClearFilters={() => url.update({ status: null })}
        toolbar={
          <div className="flex gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="featured-placement">Placement</Label>
              <Select
                id="featured-placement"
                value={placement}
                onChange={(e) =>
                  url.update({ placement: e.target.value === 'home_row' ? null : e.target.value })
                }
                data-testid="featured-filter-placement">
                {Object.entries(PLACEMENT_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="featured-status">Status</Label>
              <Select
                id="featured-status"
                value={url.values.status}
                onChange={(e) => url.update({ status: e.target.value || null })}
                data-testid="featured-filter-status">
                <option value="">All</option>
                {Object.entries(STATUS_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        }
      />
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent
          title={placement === 'feed' ? 'Feature in the For You feed' : 'Feature a product'}
          description={
            placement === 'feed'
              ? 'It shows in everyone’s feed at the position you choose, labelled Featured, for the dates you choose.'
              : 'It shows on Home, labelled Featured, in the position you choose for the dates you choose.'
          }
          testId="featured-dialog">
          <AddForm
            placement={placement}
            feedPositions={list.data?.feedPositions ?? []}
            positions={list.data?.positions ?? 6}
            onClose={() => setAdding(false)}
            onSaved={refresh}
          />
        </DialogContent>
      </Dialog>
      {removing ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setRemoving(null)}
          title={`Remove “${removing.product.title}” from Featured`}
          description="It leaves Home at once. The slot frees up for another product."
          confirmLabel="Remove"
          destructive
          testId="featured-remove-dialog"
          onConfirm={(reason) => remove.mutateAsync({ slot: removing, reason })}
          onStale={() => void list.refetch()}
        />
      ) : null}
    </>
  );
}

const addSchema = z
  .object({
    position: z.string().min(1),
    productId: z.string().trim().min(1, 'Enter the product or collection ID.'),
    startsAt: z.string().min(1, 'Choose when it starts.'),
    endsAt: z.string().min(1, 'Choose when it ends.'),
    reason: z
      .string()
      .trim()
      .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
      .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, {
    path: ['endsAt'],
    message: 'The end must be after the start.',
  });
type AddValues = z.infer<typeof addSchema>;

function AddForm({
  placement,
  feedPositions,
  positions,
  onClose,
  onSaved,
}: {
  placement: FeaturedPlacement;
  feedPositions: readonly number[];
  positions: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [serverError, setServerError] = useState<unknown>(null);
  const form = useForm<AddValues>({
    resolver: zodResolver(addSchema),
    defaultValues: {
      position: String(placement === 'feed' ? (feedPositions[0] ?? 3) : 1),
      productId: '',
      startsAt: '',
      endsAt: '',
      reason: '',
    },
  });
  const e = form.formState.errors;
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      const isCollection = v.productId.startsWith('col_');
      await adminApi.createFeatured({
        placement,
        position: Number(v.position),
        ...(isCollection ? { collectionId: v.productId } : { productId: v.productId }),
        startsAt: lagosInstant(v.startsAt),
        endsAt: lagosInstant(v.endsAt),
        reason: v.reason,
      });
      onSaved();
      onClose();
    } catch (err) {
      setServerError(err);
    }
  });
  const error = (id: string, message?: string) =>
    message ? (
      <p className="text-sm text-error" data-testid={`${id}-error`}>
        {message}
      </p>
    ) : null;
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="featured-position">Position</Label>
          <Select
            id="featured-position"
            data-testid="featured-position"
            {...form.register('position')}>
            {(placement === 'feed'
              ? feedPositions
              : Array.from({ length: positions }, (_, i) => i + 1)
            ).map((n) => (
              <option key={n} value={String(n)}>
                {n}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="featured-product">
            {placement === 'feed' ? 'Product or collection ID' : 'Product ID'}
          </Label>
          <Input
            id="featured-product"
            placeholder={placement === 'feed' ? 'prd_… or col_…' : 'prd_…'}
            data-testid="featured-product"
            {...form.register('productId')}
          />
          {error('featured-product', e.productId?.message)}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="featured-start">Starts (Lagos time)</Label>
          <Input
            id="featured-start"
            type="datetime-local"
            data-testid="featured-start"
            {...form.register('startsAt')}
          />
          {error('featured-start', e.startsAt?.message)}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="featured-end">Ends (Lagos time)</Label>
          <Input
            id="featured-end"
            type="datetime-local"
            data-testid="featured-end"
            {...form.register('endsAt')}
          />
          {error('featured-end', e.endsAt?.message)}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="featured-reason">Reason (goes in the audit log)</Label>
        <Textarea id="featured-reason" data-testid="featured-reason" {...form.register('reason')} />
        {error('featured-reason', e.reason?.message)}
      </div>
      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="featured-error">
          {errorMessage(serverError)}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting} data-testid="featured-confirm">
          {form.formState.isSubmitting ? 'Saving…' : 'Feature it'}
        </Button>
      </div>
    </form>
  );
}
