import type { AdminChallenge, AdminChallengeState } from '@nexa/api-contract';
import { EARNER_LEVELS } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { CLAIM_LABEL, REWARD_LABEL, STATE_LABEL, STATE_VARIANT } from '@/lib/challenge-labels';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;

function StateBadge({ c, testId }: { c: AdminChallenge; testId?: string }) {
  return (
    <Badge variant={STATE_VARIANT[c.state]} data-testid={testId}>
      {c.endedEarly ? 'Ended early' : STATE_LABEL[c.state]}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, AdminChallenge>();
const columns = [
  h.accessor('name', {
    header: 'Challenge',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.name}</span>
        <span className="text-xs text-text-muted">{row.original.goalLabel}</span>
      </div>
    ),
  }),
  h.accessor('state', { header: 'State', cell: ({ row }) => <StateBadge c={row.original} /> }),
  h.accessor((c) => REWARD_LABEL[c.rewardType], { id: 'reward', header: 'Reward' }),
  h.accessor('participants', { header: 'Joined' }),
  h.accessor('reached', { header: 'At the goal' }),
  h.accessor('startsAt', { header: 'Starts', cell: ({ getValue }) => formatDateTime(getValue()) }),
  h.accessor('endsAt', { header: 'Ends', cell: ({ getValue }) => formatDateTime(getValue()) }),
];

/** /challenges (R12) */
export function ChallengesPage() {
  const url = useUrlState(['state'] as const);
  const navigate = useNavigate();
  const me = useMe().data;
  const query = {
    state: (url.values.state || undefined) as AdminChallengeState | undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.challenges(query),
    queryFn: ({ signal }) => adminApi.listChallenges(query, { signal }),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Challenges"
        description="Sales goals with a reward. Sellers see a challenge only after you publish it. Winners are named once, when it ends."
        actions={
          hasPermission(me, 'challenges.edit') ? (
            <Button onClick={() => navigate('/challenges/new')} data-testid="challenges-new">
              <Plus aria-hidden className="h-4 w-4" /> New challenge
            </Button>
          ) : null
        }
      />
      <DataTable
        testId="challenges-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(c) => c.id}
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
        filtered={!!url.values.state}
        emptyTitle="No challenges yet"
        onClearFilters={() => url.update({ state: null })}
        onRowClick={(c) => navigate(`/challenges/${encodeURIComponent(c.id)}`)}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="challenges-state">State</Label>
            <Select
              id="challenges-state"
              value={url.values.state}
              onChange={(e) => url.update({ state: e.target.value || null })}
              data-testid="challenges-filter-state">
              <option value="">All</option>
              {Object.entries(STATE_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        }
      />
    </div>
  );
}

const row = (label: string, value: ReactNode) => (
  <div className="flex justify-between gap-4 py-2">
    <dt className="text-text-muted">{label}</dt>
    <dd className="text-right text-text">{value}</dd>
  </div>
);

/** /challenges/:id: the challenge, who won, and publish or end early. */
export function ChallengeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = useMe().data;
  const one = useQuery({
    queryKey: queryKeys.challenge(id),
    queryFn: () => adminApi.getChallenge(id),
  });
  const [action, setAction] = useState<'publish' | 'end' | null>(null);
  const act = useMutation({
    mutationFn: (v: { action: 'publish' | 'end'; reason: string; version: number }) =>
      adminApi.actOnChallenge(id, v.action, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (c) => {
      queryClient.setQueryData(queryKeys.challenge(id), c);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'challenges', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reward-claims'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
  if (one.isLoading) return <LoadingRows testId="challenge-loading" />;
  if (one.error || !one.data) {
    return (
      <ErrorState error={one.error} onRetry={() => void one.refetch()} testId="challenge-error" />
    );
  }
  const c = one.data;
  const levels = c.eligibility.levels.map((l) => EARNER_LEVELS.find((x) => x.key === l)?.name ?? l);
  return (
    <div className="flex flex-col gap-6" data-testid="challenge-detail">
      <Link to="/challenges" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Challenges
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{c.name}</h1>
            <StateBadge c={c} testId="challenge-state" />
          </div>
          <p className="text-sm text-text-muted">{c.description}</p>
        </div>
        <div className="flex gap-2">
          {c.can.edit ? (
            <Button
              variant="secondary"
              onClick={() => navigate(`/challenges/${encodeURIComponent(id)}/edit`)}
              data-testid="challenge-edit">
              Edit
            </Button>
          ) : null}
          {c.can.publish ? (
            <Button onClick={() => setAction('publish')} data-testid="challenge-publish">
              Publish
            </Button>
          ) : null}
          {c.can.end ? (
            <Button
              variant="destructive"
              onClick={() => setAction('end')}
              data-testid="challenge-end">
              End early
            </Button>
          ) : null}
          {c.state === 'ended' &&
          c.rewardType === 'airdrop' &&
          c.winners.length &&
          hasPermission(me, 'airdrops.propose') ? (
            <Button
              onClick={() => navigate(`/airdrops?challenge=${encodeURIComponent(id)}`)}
              data-testid="challenge-airdrop">
              Propose the airdrop
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Rules</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Goal', c.goalLabel)}
            {row('Starts', formatDateTime(c.startsAt))}
            {row('Ends', formatDateTime(c.endsAt))}
            {row('Levels', levels.join(', ') || 'Any')}
            {row('Categories', c.eligibility.categorySlugs.join(', ') || 'Any')}
            {row('Winners', c.winnerLimit ? `First ${c.winnerLimit}` : 'Everyone at the goal')}
            {row('Reward', `${c.rewardTitle} (${REWARD_LABEL[c.rewardType]})`)}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Results</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Joined', c.participants)}
            {row('At the goal', c.reached)}
          </dl>
          {c.winners.length ? (
            <table className="mt-3 w-full text-sm" data-testid="challenge-winners">
              <thead>
                <tr className="text-left text-text-muted">
                  <th className="py-1 pr-3 font-normal">Place</th>
                  <th className="py-1 pr-3 font-normal">Winner</th>
                  <th className="py-1 pr-3 font-normal">Got there</th>
                  <th className="py-1 font-normal">Reward</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {c.winners.map((w) => (
                  <tr key={w.userId}>
                    <td className="py-2 pr-3">{w.place}</td>
                    <td className="py-2 pr-3">
                      {w.name}
                      <span className="block text-xs text-text-muted">{w.storeName ?? '—'}</span>
                    </td>
                    <td className="py-2 pr-3 text-text-muted">{formatDateTime(w.reachedAt)}</td>
                    <td className="py-2">
                      {w.rewardStatus ? CLAIM_LABEL[w.rewardStatus] : REWARD_LABEL[c.rewardType]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-3 text-sm text-text-muted" data-testid="challenge-no-winners">
              {c.state === 'ended' ? 'Nobody reached the goal.' : 'Winners are named when it ends.'}
            </p>
          )}
        </Card>
      </div>
      {action ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setAction(null)}
          title={action === 'publish' ? `Publish “${c.name}”` : `End “${c.name}” now`}
          description={
            action === 'publish'
              ? 'Sellers can see it and join at once. A published challenge can’t be edited.'
              : 'Whoever is at the goal now wins. It can’t be started again.'
          }
          confirmLabel={action === 'publish' ? 'Publish' : 'End it now'}
          destructive={action === 'end'}
          typedConfirmation={action === 'end' ? c.name : undefined}
          testId={`challenge-${action}-dialog`}
          onConfirm={(reason) => act.mutateAsync({ action, reason, version: c.version })}
          onStale={() => void one.refetch()}
        />
      ) : null}
    </div>
  );
}
