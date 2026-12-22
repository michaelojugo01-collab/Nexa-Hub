import type { AdminCampaignPost } from '@nexa/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { money, POST_VARIANT, refreshCampaigns } from '@/lib/campaign-labels';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';

import { wholeNumber } from './CampaignDialogs';

type Action = keyof AdminCampaignPost['can'] | 'block' | 'unblock';
const NOTE = {
  label: 'What the creator reads',
  placeholder: 'Say what was wrong, in plain words.',
  min: 10,
  max: 500,
};
const TEXT: Record<
  Action,
  { label: string; description: string; destructive?: boolean; note?: boolean }
> = {
  approve: {
    label: 'Approve post',
    description: 'Its views count from now, and money is kept aside for it.',
  },
  reject: {
    label: 'Reject post',
    description: 'It earns nothing, and this is final.',
    destructive: true,
    note: true,
  },
  check: {
    label: 'Record the check',
    description:
      'Open the post and read the count there. The server works out the pay, then holds it for a few days.',
  },
  void: {
    label: 'Cancel post',
    description: 'Any pay on hold goes back into the campaign’s budget. This can’t be undone.',
    destructive: true,
    note: true,
  },
  block: {
    label: 'Block from campaigns',
    description:
      'They can’t join or post any more. Pay they already have isn’t touched. They’re told they can’t join, not why.',
    destructive: true,
  },
  unblock: { label: 'Unblock', description: 'They can join campaigns again.' },
};
const RESULT = { ok: 'Found', missing: 'Missing', look: 'Look' } as const;

const row = (label: string, value: ReactNode, testId?: string) => (
  <div className="flex justify-between gap-4 py-2">
    <dt className="text-text-muted">{label}</dt>
    <dd className="text-right text-text" data-testid={testId}>
      {value}
    </dd>
  </div>
);

/** /campaigns/posts/:id: everything needed to decide a post, or to check its locked views. */
export function CampaignPostPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const me = useMe().data;
  const [action, setAction] = useState<Action | null>(null);
  const [views, setViews] = useState('');
  const [stillUp, setStillUp] = useState(true);
  const one = useQuery({
    queryKey: queryKeys.campaignPost(id),
    queryFn: () => adminApi.getCampaignPost(id),
  });
  const act = useMutation({
    mutationFn: async (v: {
      action: Action;
      reason: string;
      note: string;
      post: AdminCampaignPost;
    }) => {
      if (v.action === 'block' || v.action === 'unblock') {
        await adminApi.blockClipper(v.post.person.userId, v.action, v.reason);
        return;
      }
      await adminApi.actOnCampaignPost(id, v.action, {
        reason: v.reason,
        expectedVersion: v.post.version,
        message: v.note || null,
        ...(v.action === 'check' ? { stillUp, views: stillUp ? wholeNumber(views) : null } : {}),
      });
    },
    onSuccess: () => refreshCampaigns(queryClient),
  });
  if (one.isLoading) return <LoadingRows testId="campaign-post-loading" />;
  if (one.error || !one.data) {
    return (
      <ErrorState
        error={one.error}
        onRetry={() => void one.refetch()}
        testId="campaign-post-error"
      />
    );
  }
  const p = one.data;
  const canBlock = hasPermission(me, 'campaigns.money');
  const buttons = (['approve', 'check', 'reject', 'void'] as const).filter((a) => p.can[a]);
  const chosen = action ? TEXT[action] : null;
  return (
    <div className="flex flex-col gap-6" data-testid="campaign-post">
      <Link
        to={`/campaigns/${encodeURIComponent(p.campaign.id)}`}
        className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {p.campaign.title}
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">@{p.account.handle}</h1>
            <Badge variant={POST_VARIANT[p.state]} data-testid="campaign-post-state">
              {p.stateLabel}
            </Badge>
          </div>
          <a
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-sm text-accent">
            Open the post on {p.account.platformLabel}
            <ExternalLink aria-hidden className="h-4 w-4" />
          </a>
        </div>
        <div className="flex gap-2">
          {buttons.map((a) => (
            <Button
              key={a}
              variant={TEXT[a].destructive ? 'secondary' : 'primary'}
              onClick={() => setAction(a)}
              data-testid={`campaign-post-${a}`}>
              {TEXT[a].label}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        <Card data-testid="campaign-post-signals">
          <h2 className="mb-2 font-medium text-text">Things to look at</h2>
          {p.signals.length ? (
            <ul className="list-disc pl-5 text-sm text-text">
              {p.signals.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Nothing unusual found.</p>
          )}
          <p className="mt-2 text-xs text-text-muted">
            Hints only. The creator and the owner never see them.
          </p>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Views and pay</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Pays', p.campaign.payLabel)}
            {p.views
              ? row(
                  p.views.estimated ? 'Views (estimated)' : 'Views (checked)',
                  p.views.label,
                  'campaign-post-views',
                )
              : null}
            {p.locksAt ? row('Views lock', formatDateTime(p.locksAt)) : null}
            {p.insightsNote ? row('Insights screenshot', p.insightsNote) : null}
            {row('Kept for this post', money(p.reserve))}
            {p.earnings ? row('Earned', money(p.earnings), 'campaign-post-earned') : null}
            {p.heldUntil ? row('On hold until', formatDateTime(p.heldUntil)) : null}
          </dl>
          {p.insightsUrl ? (
            <a
              href={p.insightsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent">
              Open the screenshot
            </a>
          ) : null}
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">The post</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Posted', formatDateTime(p.postedAt))}
            {row('Submitted', formatDateTime(p.submittedAt))}
            {row('Caption', p.caption ?? 'Not given')}
            {p.checks.map((k) => (
              <div key={k.key} className="flex justify-between gap-4 py-2">
                <dt className="text-text-muted">{k.label}</dt>
                <dd className="text-right text-text">
                  {RESULT[k.result]}
                  {k.detail ? ` · ${k.detail}` : ''}
                </dd>
              </div>
            ))}
            {p.rejection
              ? row(
                  'Rejected for',
                  [p.rejection.label, p.rejection.message].filter(Boolean).join(': '),
                )
              : null}
            {p.disputeMessage
              ? row('What was said to Nexa', p.disputeMessage, 'campaign-post-dispute')
              : null}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Creator</h2>
          <dl className="divide-y divide-border text-sm">
            {row(
              'Name',
              me?.sections.includes('users') ? (
                <Link to={`/users/${encodeURIComponent(p.person.userId)}`} className="text-accent">
                  {p.person.name}
                </Link>
              ) : (
                p.person.name
              ),
            )}
            {row('Followers', p.account.followers?.toLocaleString('en-NG') ?? 'Not recorded')}
            {row(
              'Campaigns',
              p.person.blocked ? <Badge variant="error">Blocked</Badge> : 'Allowed',
              'campaign-post-blocked',
            )}
          </dl>
          {canBlock ? (
            <Button
              size="sm"
              variant="secondary"
              className="mt-3"
              onClick={() => setAction(p.person.blocked ? 'unblock' : 'block')}
              data-testid="campaign-post-block">
              {TEXT[p.person.blocked ? 'unblock' : 'block'].label}
            </Button>
          ) : null}
        </Card>
        <Card className="col-span-2">
          <h2 className="mb-2 font-medium text-text">What happened</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {p.events.map((e) => (
              <li key={`${e.at}${e.label}`} className="text-text">
                <span className="text-text-muted">{formatDateTime(e.at)}</span> {e.label}
                {e.detail ? `: ${e.detail}` : ''}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {action && chosen ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setAction(null)}
          title={`${chosen.label}: @${p.account.handle}`}
          description={
            action === 'check' && !p.needsViews
              ? 'Open the post and check it’s still there. It pays a fixed fee, held for a few days first.'
              : chosen.description
          }
          confirmLabel={chosen.label}
          destructive={chosen.destructive}
          note={chosen.note ? NOTE : undefined}
          testId="campaign-post-action"
          onConfirm={(reason, note) => act.mutateAsync({ action, reason, note, post: p })}
          onStale={() => void one.refetch()}>
          {action === 'check' ? (
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  checked={stillUp}
                  onChange={(e) => setStillUp(e.target.checked)}
                  data-testid="campaign-post-still-up"
                />
                The post is still up and public
              </label>
              {!stillUp ? (
                <p className="text-sm text-text-muted">It’s cancelled and earns nothing.</p>
              ) : p.needsViews ? (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="campaign-post-count">Views on the post now</Label>
                  <Input
                    id="campaign-post-count"
                    inputMode="numeric"
                    value={views}
                    onChange={(e) => setViews(e.target.value)}
                    data-testid="campaign-post-count"
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </ReasonDialog>
      ) : null}
    </div>
  );
}
