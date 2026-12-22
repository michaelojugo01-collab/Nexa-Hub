import type { AdminCampaign } from '@nexa/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import {
  CAMPAIGN_VARIANT,
  money,
  PLATFORM_LABEL,
  POST_VARIANT,
  refreshCampaigns,
} from '@/lib/campaign-labels';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useMe } from '@/lib/use-me';

type Action = keyof AdminCampaign['can'];
const NOTE = {
  label: 'What the owner reads',
  placeholder: 'What should they change, or why not?',
  min: 10,
  max: 500,
};
const ACTIONS: Record<
  Action,
  { label: string; description: string; destructive?: boolean; note?: boolean; secondary?: boolean }
> = {
  approve: { label: 'Approve', description: 'The owner can pay, and it goes live once paid.' },
  changes: {
    label: 'Ask for changes',
    description: 'It goes back to the owner as a draft, with your note.',
    note: true,
    secondary: true,
  },
  reject: {
    label: 'Reject',
    description: 'It can’t run. The owner reads your note.',
    note: true,
    destructive: true,
  },
  resume: { label: 'Unpause', description: 'Creators can post again.' },
  pause: {
    label: 'Pause',
    description: 'No new posts until someone at Nexa unpauses it. Approved posts keep counting.',
    secondary: true,
  },
  end: {
    label: 'End campaign',
    description:
      'No new posts. Approved posts are still counted and paid, then the unused budget goes back with its share of the fee. This can’t be undone.',
    destructive: true,
  },
};

const row = (label: string, value: ReactNode, testId?: string) => (
  <div className="flex justify-between gap-4 py-2">
    <dt className="text-text-muted">{label}</dt>
    <dd className="text-right text-text" data-testid={testId}>
      {value}
    </dd>
  </div>
);

/** /campaigns/:id: what will be shown, the money, its posts, and Nexa's decision. */
export function CampaignDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const me = useMe().data;
  const [action, setAction] = useState<Action | null>(null);
  const one = useQuery({
    queryKey: queryKeys.campaign(id),
    queryFn: () => adminApi.getCampaign(id),
  });
  const act = useMutation({
    mutationFn: (v: { action: Action; reason: string; note: string; version: number }) =>
      adminApi.actOnCampaign(id, v.action, {
        reason: v.reason,
        expectedVersion: v.version,
        ownerNote: v.note || null,
      }),
    onSuccess: (c) => {
      queryClient.setQueryData(queryKeys.campaign(id), c);
      refreshCampaigns(queryClient);
    },
  });
  if (one.isLoading) return <LoadingRows testId="campaign-loading" />;
  if (one.error || !one.data) {
    return (
      <ErrorState error={one.error} onRetry={() => void one.refetch()} testId="campaign-error" />
    );
  }
  const c = one.data;
  const nexa = c.owner.kind === 'nexa';
  const chosen = action ? ACTIONS[action] : null;
  return (
    <div className="flex flex-col gap-6" data-testid="campaign-detail">
      <Link to="/campaigns" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Campaigns
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{c.title || 'Untitled'}</h1>
            <Badge variant={CAMPAIGN_VARIANT[c.state]} data-testid="campaign-state">
              {c.stateLabel}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            {c.typeLabel} by {c.owner.name} · {c.categoryName}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {(Object.keys(ACTIONS) as Action[])
            .filter((a) => c.can[a])
            .map((a) => (
              <Button
                key={a}
                variant={ACTIONS[a].destructive || ACTIONS[a].secondary ? 'secondary' : 'primary'}
                onClick={() => setAction(a)}
                data-testid={`campaign-${a}`}>
                {ACTIONS[a].label}
              </Button>
            ))}
        </div>
      </div>
      {nexa && c.state === 'in_review' && c.proposedBy?.id === me?.id ? (
        <Card className="bg-surface-muted" data-testid="campaign-own-proposal">
          <p className="text-sm text-text">You proposed this, so someone else has to approve it.</p>
        </Card>
      ) : null}
      <div className="grid grid-cols-2 items-start gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">What creators see</h2>
          <p className="mb-3 whitespace-pre-line text-sm text-text">{c.description}</p>
          <dl className="divide-y divide-border text-sm" data-testid="campaign-brief">
            {row('Do', c.brief.dos.join(' · ') || '—')}
            {row('Don’t', c.brief.donts.join(' · ') || '—')}
            {row('Caption', c.brief.caption ?? '—')}
            {row('Hashtag', c.brief.hashtag ?? '—')}
            {row('Mention', c.brief.mention ?? '—')}
            {row('Platforms', c.platforms.map((p) => PLATFORM_LABEL[p]).join(', '))}
            {row('Who can join', c.whoCanJoin.join(' · ') || 'Everyone')}
            {row(
              'Files',
              c.assets.length
                ? c.assets.map((a) => (
                    <span key={a.id} className="block">
                      {a.url ? (
                        <a
                          href={a.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent">
                          {a.title}
                        </a>
                      ) : (
                        a.title
                      )}
                    </span>
                  ))
                : '—',
            )}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Money</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Pays', c.payLabel)}
            {row('Limit', c.capLabel)}
            {row('Budget', money(c.quote.budget), 'campaign-budget')}
            {row('Fee on top', money(c.quote.fee))}
            {row('Owner pays', money(c.quote.total))}
            {c.money ? (
              <>
                {row('Paid to creators', money(c.money.spent), 'campaign-spent')}
                {row('Kept for approved posts', money(c.money.committed))}
                {row('Left', money(c.money.remaining), 'campaign-left')}
              </>
            ) : null}
            {c.refund && (c.state === 'ended' || c.state === 'settled')
              ? row(
                  c.refund.sentAt ? 'Sent back' : 'Going back, for now',
                  money(c.refund.total),
                  'campaign-refund',
                )
              : null}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Dates and people</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Created', formatDateTime(c.createdAt))}
            {row(
              'Starts',
              c.startsAt ? formatDateTime(c.startsAt) : nexa ? 'Once approved' : 'Once paid',
            )}
            {row('Ends', c.endsAt ? formatDateTime(c.endsAt) : '—')}
            {c.owner.userId
              ? row(
                  'Owner',
                  me?.sections.includes('users') ? (
                    <Link
                      to={`/users/${encodeURIComponent(c.owner.userId)}`}
                      className="text-accent">
                      {c.owner.name}
                    </Link>
                  ) : (
                    c.owner.name
                  ),
                )
              : null}
            {c.proposedBy
              ? row('Proposed by', `${c.proposedBy.name} (${ROLE_LABEL[c.proposedBy.role]})`)
              : null}
            {c.ownerNote ? row('Our note to the owner', c.ownerNote) : null}
          </dl>
        </Card>
        {c.money ? <Posts id={c.id} /> : null}
      </div>
      {action && chosen ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setAction(null)}
          title={`${chosen.label}: ${c.title}`}
          description={
            nexa && action === 'approve'
              ? 'It goes live now, paid from the marketing budget.'
              : nexa && action === 'end'
                ? 'No new posts. Approved posts are still counted and paid, then the rest returns to the marketing budget. This can’t be undone.'
                : chosen.description
          }
          confirmLabel={chosen.label}
          destructive={chosen.destructive}
          typedConfirmation={action === 'end' ? c.title : undefined}
          note={chosen.note && !(nexa && action === 'reject') ? NOTE : undefined}
          testId="campaign-action"
          onConfirm={(reason, note) =>
            act.mutateAsync({ action, reason, note, version: c.version })
          }
          onStale={() => void one.refetch()}
        />
      ) : null}
    </div>
  );
}

function Posts({ id }: { id: string }) {
  const query = { campaignId: id, limit: 50 };
  const posts = useQuery({
    queryKey: queryKeys.campaignPosts(query),
    queryFn: ({ signal }) => adminApi.listCampaignPosts(query, { signal }),
  });
  return (
    <Card data-testid="campaign-posts">
      <h2 className="mb-2 font-medium text-text">Posts</h2>
      {posts.data ? (
        posts.data.data.length ? (
          <ul className="divide-y divide-border text-sm">
            {posts.data.data.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <Link to={`/campaigns/posts/${encodeURIComponent(p.id)}`} className="text-accent">
                  @{p.account.handle}
                </Link>
                <Badge variant={POST_VARIANT[p.state]}>{p.stateLabel}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">No posts yet.</p>
        )
      ) : posts.error ? (
        <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />
      ) : (
        <LoadingRows rows={3} />
      )}
      {posts.data?.nextCursor ? (
        <p className="mt-2 text-sm text-text-muted">The newest 50 are shown.</p>
      ) : null}
    </Card>
  );
}
