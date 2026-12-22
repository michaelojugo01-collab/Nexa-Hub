import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  type AdminCollection,
  type AdminCollectionStatus,
  type FeedWeightValues,
  type FeedWeights,
  type LeaderboardExclusion,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';

import { ReasonDialog } from '@/components/ReasonDialog';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

const TABS = [
  { key: 'collections', label: 'Collections' },
  { key: 'weights', label: 'Feed weights' },
  { key: 'preview', label: 'Feed preview' },
  { key: 'exclusions', label: 'Leaderboard exclusions' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** A change waiting for its reason. */
type Pending = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  testId: string;
  run: (reason: string) => Promise<unknown>;
};

function useAfterChange() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'discovery'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };
}

/** R10: what the discovery surfaces show. Every change needs a reason and is audited. */
export function DiscoveryPage() {
  const url = useUrlState(['tab', 'user', 'personalised'] as const);
  const me = useMe().data;
  // Feed weights and the preview only when the server allows them.
  const tabs = TABS.filter(
    (t) => (t.key !== 'weights' && t.key !== 'preview') || hasPermission(me, 'feed.view'),
  );
  const tab: Tab = tabs.find((t) => t.key === url.values.tab)?.key ?? 'collections';
  const [pending, setPending] = useState<Pending | null>(null);
  const after = useAfterChange();

  return (
    <>
      <PageHeader
        title="Discovery"
        description="Featured collections, how the For You feed scores items, and who is left off the leaderboards. Featured places in the feed are under Featured."
      />
      <div className="flex gap-1 border-b border-border" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => url.update({ tab: t.key === 'collections' ? null : t.key })}
            className={
              tab === t.key
                ? 'border-b-2 border-primary px-3 py-2 text-sm font-medium text-text'
                : 'border-b-2 border-transparent px-3 py-2 text-sm text-text-muted'
            }
            data-testid={`discovery-tab-${t.key}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'collections' ? (
        <Collections canEdit={hasPermission(me, 'collections.edit')} onChange={setPending} />
      ) : null}
      {tab === 'weights' ? <Weights onChange={setPending} /> : null}
      {tab === 'preview' ? (
        <Preview
          userId={url.values.user}
          forceOff={url.values.personalised === 'off'}
          onShow={(user, forceOff) =>
            url.update({ user: user || null, personalised: forceOff ? 'off' : null })
          }
        />
      ) : null}
      {tab === 'exclusions' ? (
        <Exclusions canEdit={hasPermission(me, 'leaderboards.exclude')} onChange={setPending} />
      ) : null}
      {pending ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={pending.title}
          description={pending.description}
          confirmLabel={pending.confirmLabel}
          destructive={pending.destructive}
          testId={pending.testId}
          onConfirm={async (reason) => {
            await pending.run(reason);
            after();
          }}
          onStale={after}
        />
      ) : null}
    </>
  );
}

type OnChange = (p: Pending) => void;

function Table({
  head,
  children,
  testId,
}: {
  head: string[];
  children: ReactNode;
  testId: string;
}) {
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-left text-sm" data-testid={testId}>
        <thead>
          <tr className="border-b border-border text-text-muted">
            {head.map((h, i) => (
              <th key={h || i} scope="col" className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </Card>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

// ── Collections ─────────────────────────────────────────────────────────────

const STATUS: Record<
  AdminCollectionStatus,
  { label: string; variant: 'success' | 'neutral' | 'outline' | 'warning' }
> = {
  draft: { label: 'Draft', variant: 'outline' },
  scheduled: { label: 'Scheduled', variant: 'neutral' },
  live: { label: 'Live', variant: 'success' },
  ended: { label: 'Ended', variant: 'outline' },
  unpublished: { label: 'Unpublished', variant: 'warning' },
};

function Collections({ canEdit, onChange }: { canEdit: boolean; onChange: OnChange }) {
  const list = useInfiniteQuery({
    queryKey: queryKeys.collections,
    queryFn: ({ pageParam, signal }) =>
      adminApi.listCollections({ cursor: pageParam, limit: 50 }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const after = useAfterChange();
  const [editing, setEditing] = useState<AdminCollection | 'new' | null>(null);
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  const act = (c: AdminCollection, action: 'publish' | 'unpublish') =>
    onChange({
      title: `${action === 'publish' ? 'Publish' : 'Unpublish'} “${c.title}”`,
      description:
        action === 'publish'
          ? 'It shows in the app and on the web for its dates.'
          : 'It leaves the app and the web at once.',
      confirmLabel: action === 'publish' ? 'Publish' : 'Unpublish',
      destructive: action === 'unpublish',
      testId: 'collection-action-dialog',
      run: (reason) =>
        adminApi.collectionAction(c.id, action, { reason, expectedVersion: c.version }),
    });

  if (list.isPending) return <LoadingRows />;
  if (!list.data) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <div className="flex flex-col gap-3">
      {canEdit ? (
        <div>
          <Button onClick={() => setEditing('new')} data-testid="collection-new">
            New collection
          </Button>
        </div>
      ) : null}
      {rows.length ? (
        <Table
          testId="collections-table"
          head={['Collection', 'Status', 'Items', 'From', 'Until', '']}>
          {rows.map((c) => (
            <tr
              key={c.id}
              className="border-b border-border last:border-0"
              data-testid={`collection-${c.slug}`}>
              <td className="px-3 py-2">
                <span className="block font-medium">{c.title}</span>
                <span className="text-xs text-text-muted">/c/{c.slug}</span>
              </td>
              <td className="px-3 py-2">
                <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
              </td>
              <td className="px-3 py-2">{c.items.length}</td>
              <td className="px-3 py-2">{c.startsAt ? formatDateTime(c.startsAt) : 'Not set'}</td>
              <td className="px-3 py-2">{c.endsAt ? formatDateTime(c.endsAt) : 'Not set'}</td>
              <td className="px-3 py-2">
                <div className="flex justify-end gap-2">
                  {c.can.edit ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditing(c)}
                      data-testid={`collection-edit-${c.slug}`}>
                      Edit
                    </Button>
                  ) : null}
                  {c.can.publish ? (
                    <Button
                      size="sm"
                      onClick={() => act(c, 'publish')}
                      data-testid={`collection-publish-${c.slug}`}>
                      Publish
                    </Button>
                  ) : null}
                  {c.can.unpublish ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => act(c, 'unpublish')}
                      data-testid={`collection-unpublish-${c.slug}`}>
                      Unpublish
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="No collections yet" />
      )}
      {list.hasNextPage ? (
        <Button
          variant="secondary"
          onClick={() => void list.fetchNextPage()}
          disabled={list.isFetchingNextPage}>
          Load more
        </Button>
      ) : null}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing ? (
          <DialogContent
            title={editing === 'new' ? 'New collection' : `Edit “${editing.title}”`}
            description={
              editing === 'new'
                ? 'It starts as a draft. Add the cover, items and dates next, then publish it.'
                : 'Items show in the order listed here. Items that stop being live drop out by themselves.'
            }
            testId="collection-dialog">
            <CollectionForm
              collection={editing === 'new' ? null : editing}
              onSaved={() => {
                setEditing(null);
                after();
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

/** Lagos has no daylight saving: always UTC+1. */
const toLagosInput = (iso: string | null) =>
  iso ? new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 16) : '';
const fromLagosInput = (local: string) => (local ? `${local}:00+01:00` : null);

function CollectionForm({
  collection,
  onSaved,
}: {
  collection: AdminCollection | null;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(collection?.title ?? '');
  const [description, setDescription] = useState(collection?.description ?? '');
  const [coverUrl, setCoverUrl] = useState(collection?.coverUrl ?? '');
  const [note, setNote] = useState(collection?.curatorNote ?? '');
  const [items, setItems] = useState(collection?.items.map((i) => i.id).join('\n') ?? '');
  const [startsAt, setStartsAt] = useState(toLagosInput(collection?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(toLagosInput(collection?.endsAt ?? null));
  const hidden = collection?.items.filter((i) => i.hiddenReason) ?? [];

  const [reason, setReason] = useState('');
  // The form stays open with everything typed when the server refuses the change.
  const save = useMutation({
    mutationFn: () =>
      collection
        ? adminApi.updateCollection(collection.id, {
            title,
            description,
            coverUrl: coverUrl.trim() || null,
            curatorNote: note.trim() || null,
            productIds: items.split(/[\s,]+/).filter(Boolean),
            startsAt: fromLagosInput(startsAt),
            endsAt: fromLagosInput(endsAt),
            reason: reason.trim(),
            expectedVersion: collection.version,
          })
        : adminApi.createCollection({ title, description, reason: reason.trim() }),
    onSuccess: onSaved,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field id="collection-title" label="Title">
        <Input
          id="collection-title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          data-testid="collection-title"
        />
      </Field>
      <Field id="collection-description" label="Description">
        <Textarea
          id="collection-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          data-testid="collection-description"
        />
      </Field>
      {collection ? (
        <>
          <Field id="collection-cover" label="Cover image URL">
            <Input
              id="collection-cover"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
            />
          </Field>
          <Field id="collection-note" label="Curator’s note (optional)">
            <Textarea id="collection-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Field id="collection-items" label="Product IDs, one per line, in order">
            <Textarea
              id="collection-items"
              rows={6}
              value={items}
              onChange={(e) => setItems(e.target.value)}
              data-testid="collection-items"
            />
          </Field>
          {hidden.length ? (
            <ul className="text-xs text-warning" data-testid="collection-hidden">
              {hidden.map((i) => (
                <li key={i.id}>
                  {i.title} is not shown: {i.hiddenReason}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <Field id="collection-start" label="Starts (Lagos time)">
              <Input
                id="collection-start"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </Field>
            <Field id="collection-end" label="Ends (Lagos time)">
              <Input
                id="collection-end"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </Field>
          </div>
        </>
      ) : null}
      <Field id="collection-reason" label="Reason (goes in the audit log)">
        <Textarea
          id="collection-reason"
          required
          minLength={ADMIN_REASON_MIN}
          maxLength={ADMIN_REASON_MAX}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          data-testid="collection-reason"
        />
      </Field>
      {save.isError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="collection-error">
          {errorMessage(save.error)}
        </div>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={save.isPending} data-testid="collection-save">
          {save.isPending ? 'Saving…' : collection ? 'Save' : 'Create draft'}
        </Button>
      </div>
    </form>
  );
}

// ── Feed weights ────────────────────────────────────────────────────────────

const WEIGHTS: { key: keyof FeedWeightValues; label: string; help: string }[] = [
  { key: 'recency', label: 'Recency', help: 'How new the item is.' },
  { key: 'velocity', label: 'Sales velocity', help: 'Sales in the last 7 days.' },
  { key: 'rating', label: 'Rating', help: 'The same for everyone until reviews exist (R11).' },
  { key: 'trust', label: 'Seller trust', help: 'Verified, few refunds, no warnings.' },
  { key: 'match', label: 'Match', help: 'Interests, followed stores, viewed categories.' },
];

function Weights({ onChange }: { onChange: OnChange }) {
  const query = useQuery({
    queryKey: queryKeys.feedWeights,
    queryFn: ({ signal }) => adminApi.getFeedWeights({ signal }),
  });
  if (query.isPending) return <LoadingRows rows={5} />;
  if (!query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  // A new version (saved here or by someone else) starts the form again.
  return <WeightsForm key={query.data.version} data={query.data} onChange={onChange} />;
}

function WeightsForm({ data, onChange }: { data: FeedWeights; onChange: OnChange }) {
  const [values, setValues] = useState(
    () =>
      Object.fromEntries(WEIGHTS.map((w) => [w.key, String(data.weights[w.key])])) as Record<
        keyof FeedWeightValues,
        string
      >,
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onChange({
      title: 'Change the feed weights',
      description: 'Everyone’s For You feed is scored with these from the next request.',
      confirmLabel: 'Save weights',
      testId: 'weights-dialog',
      run: (reason) =>
        adminApi.updateFeedWeights({
          weights: {
            recency: Number(values.recency),
            velocity: Number(values.velocity),
            rating: Number(values.rating),
            trust: Number(values.trust),
            match: Number(values.match),
          },
          reason,
          expectedVersion: data.version,
        }),
    });
  };
  return (
    <Card className="p-4">
      <form onSubmit={submit} className="flex flex-col gap-4" data-testid="weights-form">
        <p className="text-sm text-text-muted">
          Each weight is between 0 and 1, and together they must add up to 1.
          {data.can.edit ? '' : ' Your role can see them but not change them.'}
        </p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {WEIGHTS.map((w) => (
            <Field key={w.key} id={`weight-${w.key}`} label={w.label}>
              <Input
                id={`weight-${w.key}`}
                type="number"
                min={0}
                max={1}
                step={0.01}
                required
                disabled={!data.can.edit}
                value={values[w.key]}
                onChange={(e) => setValues((v) => ({ ...v, [w.key]: e.target.value }))}
                data-testid={`weight-${w.key}`}
              />
              <span className="text-xs text-text-muted">{w.help}</span>
            </Field>
          ))}
        </div>
        <p className="text-xs text-text-muted" data-testid="weights-rules">
          Recency halves every {data.halfLifeDays} days. {data.pageSize} items per page, at most{' '}
          {data.maxPerSeller} per seller. Featured places: {data.featuredPositions.join(', ')}.
          {data.updatedBy && data.updatedAt
            ? ` Last changed by ${data.updatedBy.name}, ${formatDateTime(data.updatedAt)}.`
            : ''}
        </p>
        {data.can.edit ? (
          <div>
            <Button type="submit" data-testid="weights-save">
              Save weights
            </Button>
          </div>
        ) : null}
      </form>
    </Card>
  );
}

// ── Feed preview ────────────────────────────────────────────────────────────

function Preview({
  userId,
  forceOff,
  onShow,
}: {
  userId: string;
  /** Preview without personalisation. It can't be forced on: the server follows the consent. */
  forceOff: boolean;
  onShow: (userId: string, forceOff: boolean) => void;
}) {
  const [draft, setDraft] = useState(userId);
  const [off, setOff] = useState(forceOff);
  const query = useQuery({
    queryKey: queryKeys.feedPreview(userId, forceOff),
    queryFn: ({ signal }) =>
      adminApi.previewFeed(
        { ...(userId ? { userId } : {}), ...(forceOff ? { personalised: false } : {}) },
        { signal },
      ),
  });
  const data = query.data;
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onShow(draft.trim(), off);
        }}>
        <Field id="preview-user" label="User ID (empty for a guest)">
          <Input
            id="preview-user"
            placeholder="usr_…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            data-testid="preview-user"
          />
        </Field>
        <Field id="preview-personalised" label="Personalisation">
          <Select
            id="preview-personalised"
            value={off ? 'off' : 'own'}
            onChange={(e) => setOff(e.target.value === 'off')}
            data-testid="preview-personalised">
            <option value="own">The person’s own choice</option>
            <option value="off">Off</option>
          </Select>
        </Field>
        <Button type="submit" data-testid="preview-show">
          Show feed
        </Button>
      </form>
      {query.isPending ? <LoadingRows /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {data ? (
        <>
          <p className="text-sm text-text-muted" data-testid="preview-label">
            {data.userLabel}, personalisation {data.personalised ? 'on' : 'off'}. Previews are in
            the audit log.
          </p>
          <Table
            testId="preview-table"
            head={['#', 'Item', 'Reason', ...WEIGHTS.map((w) => w.label), 'Feedback ×', 'Score']}>
            {data.items.map((i) => (
              <tr key={i.position} className="border-b border-border last:border-0">
                <td className="px-3 py-2">{i.position}</td>
                <td className="px-3 py-2">
                  <span className="block font-medium">{i.title}</span>
                  <span className="text-xs text-text-muted">{i.storeName ?? i.kind}</span>
                </td>
                <td className="px-3 py-2">
                  {i.reason.text}
                  {i.featured ? (
                    <Badge variant="neutral" className="ml-2">
                      {i.featured.label}
                    </Badge>
                  ) : null}
                </td>
                {WEIGHTS.map((w) => (
                  <td key={w.key} className="px-3 py-2">
                    {i.breakdown?.[w.key] ?? '–'}
                  </td>
                ))}
                <td className="px-3 py-2">{i.breakdown?.multiplier ?? '–'}</td>
                <td className="px-3 py-2 font-medium">{i.breakdown?.score ?? '–'}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
    </div>
  );
}

// ── Leaderboard exclusions ──────────────────────────────────────────────────

function Exclusions({ canEdit, onChange }: { canEdit: boolean; onChange: OnChange }) {
  const [slug, setSlug] = useState('');
  const list = useInfiniteQuery({
    queryKey: queryKeys.leaderboardExclusions,
    queryFn: ({ pageParam, signal }) =>
      adminApi.listLeaderboardExclusions({ cursor: pageParam, limit: 50 }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const add = (e: FormEvent) => {
    e.preventDefault();
    const storeSlug = slug.trim();
    if (!storeSlug) return;
    onChange({
      title: `Leave ${storeSlug} off the leaderboards`,
      description: 'The store and its products leave every leaderboard at once.',
      confirmLabel: 'Exclude',
      destructive: true,
      testId: 'exclusion-dialog',
      run: async (reason) => {
        await adminApi.createLeaderboardExclusion({ storeSlug, reason });
        setSlug('');
      },
    });
  };
  const remove = (x: LeaderboardExclusion) =>
    onChange({
      title: `Put ${x.store.name} back on the leaderboards`,
      description: 'It can rank again, unless the seller has opted out.',
      confirmLabel: 'Put back',
      testId: 'exclusion-remove-dialog',
      run: (reason) =>
        adminApi.removeLeaderboardExclusion(x.id, { reason, expectedVersion: x.version }),
    });
  if (list.isPending) return <LoadingRows />;
  if (!list.data) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const rows = list.data.pages.flatMap((p) => p.data);
  return (
    <div className="flex flex-col gap-3">
      {canEdit ? (
        <form className="flex flex-wrap items-end gap-3" onSubmit={add}>
          <Field id="exclusion-store" label="Store username">
            <Input
              id="exclusion-store"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              data-testid="exclusion-store"
            />
          </Field>
          <Button type="submit" data-testid="exclusion-add">
            Exclude store
          </Button>
        </form>
      ) : null}
      {rows.length ? (
        <Table testId="exclusions-table" head={['Store', 'Reason', 'Added by', 'Status', '']}>
          {rows.map((x) => (
            <tr
              key={x.id}
              className="border-b border-border last:border-0"
              data-testid={`exclusion-${x.store.slug}`}>
              <td className="px-3 py-2 font-medium">{x.store.name}</td>
              <td className="px-3 py-2">{x.reason}</td>
              <td className="px-3 py-2">
                {x.createdBy.name}, {formatDateTime(x.createdAt)}
              </td>
              <td className="px-3 py-2">
                {x.removedAt ? `Put back ${formatDateTime(x.removedAt)}` : 'Excluded'}
              </td>
              <td className="px-3 py-2 text-right">
                {x.can.remove ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => remove(x)}
                    data-testid={`exclusion-remove-${x.store.slug}`}>
                    Put back
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="No stores are excluded" />
      )}
      {list.hasNextPage ? (
        <Button variant="secondary" onClick={() => void list.fetchNextPage()}>
          Load more
        </Button>
      ) : null}
    </div>
  );
}
