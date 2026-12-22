import type { MetricsQuery, PlatformMetric } from '@nexa/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Target } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission, visibleSections } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const BLURB: Record<string, string> = {
  users: 'Find a user or seller, restrict or suspend, reveal contact details with a reason.',
  moderation: 'Listings held by the screening lists, waiting for a person.',
  reports: 'What buyers and sellers reported.',
  lists: 'Prohibited categories, screening words, reserved names.',
  disputes: 'Refund requests escalated to Nexa.',
  kyc: 'Identity checks that need a person.',
  payouts: 'Weekly payouts to sellers; failed, frozen and paused ones.',
  ledger: 'Every money movement, read only.',
  adjustments: 'Corrections to the ledger, proposed and approved by two people.',
  featured: 'The Featured row on Home.',
  students: 'Student IDs waiting for a person, and every student check.',
  campuses: 'Campuses, their school email domains and pickup points.',
  flags: 'Which release modules are on in the app.',
  kill_switches: 'Switch checkout, payouts, sign-ups, publishing or uploads off in an emergency.',
  audit_log: 'Every admin action: who, what, before and after, and why.',
  admin_users: 'Who can use this panel, and with which role.',
};

const RANGES: { key: MetricsQuery['range']; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'custom', label: 'Custom' },
];

/** One figure, exactly as the server formatted it. The panel adds nothing up. */
function MetricCard({ m }: { m: PlatformMetric }) {
  const Arrow = !m.change
    ? null
    : m.change.direction === 'up'
      ? ArrowUpRight
      : m.change.direction === 'down'
        ? ArrowDownRight
        : ArrowRight;
  return (
    <Card className="flex flex-col gap-1" data-testid={`metric-${m.key}`}>
      <span className="text-sm text-text-muted">{m.label}</span>
      <span
        className="text-2xl font-semibold tabular-nums text-text"
        data-testid={`metric-${m.key}-value`}>
        {m.display}
      </span>
      {m.change && Arrow ? (
        <span
          className={cn(
            'flex items-center gap-1 text-xs',
            m.change.good === true
              ? 'text-success'
              : m.change.good === false
                ? 'text-error'
                : 'text-text-muted',
          )}>
          <Arrow aria-hidden className="h-3 w-3" />
          {m.change.label}
          {m.previousDisplay ? (
            <span className="text-text-muted"> · was {m.previousDisplay}</span>
          ) : null}
        </span>
      ) : null}
      {m.target ? (
        <span className="flex items-center gap-1 text-xs" data-testid={`metric-${m.key}-target`}>
          <Target aria-hidden className="h-3 w-3 text-text-muted" />
          <span className="text-text-muted">{m.target.label}</span>
          {m.target.reached ? (
            <Badge variant="success">Reached</Badge>
          ) : (
            <Badge variant="warning">Not yet</Badge>
          )}
        </span>
      ) : null}
      <span className="text-xs text-text-subtle">{m.help}</span>
    </Card>
  );
}

function Metrics() {
  const url = useUrlState(['range', 'from', 'to'] as const);
  const range = (url.values.range || '7d') as MetricsQuery['range'];
  const [from, setFrom] = useState(url.values.from);
  const [to, setTo] = useState(url.values.to);
  const query: MetricsQuery =
    range === 'custom' ? { range, from: url.values.from, to: url.values.to } : { range };
  const ready = range !== 'custom' || (!!url.values.from && !!url.values.to);
  const metrics = useQuery({
    queryKey: queryKeys.metrics(query),
    queryFn: ({ signal }) => adminApi.metrics(query, { signal }),
    placeholderData: keepPreviousData,
    enabled: ready,
  });
  return (
    <section
      className="flex flex-col gap-4"
      data-testid="home-metrics"
      aria-label="Platform metrics">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex gap-2" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <Button
              key={r.key}
              size="sm"
              variant={range === r.key ? 'primary' : 'secondary'}
              aria-pressed={range === r.key}
              onClick={() => url.update({ range: r.key === '7d' ? null : r.key })}
              data-testid={`metrics-range-${r.key}`}>
              {r.label}
            </Button>
          ))}
        </div>
        {range === 'custom' ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              url.update({ from: from || null, to: to || null });
            }}>
            <div className="flex flex-col gap-1">
              <Label htmlFor="metrics-from">From</Label>
              <Input
                id="metrics-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                data-testid="metrics-from"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="metrics-to">To</Label>
              <Input
                id="metrics-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                data-testid="metrics-to"
              />
            </div>
            <Button type="submit" size="sm" data-testid="metrics-apply">
              Show
            </Button>
          </form>
        ) : null}
        {metrics.isFetching && !metrics.isLoading ? (
          <span className="text-xs text-text-muted">Updating…</span>
        ) : null}
      </div>
      {!ready ? (
        <p className="text-sm text-text-muted">Choose the dates (Lagos days, at most a year).</p>
      ) : metrics.error ? (
        <ErrorState
          error={metrics.error}
          onRetry={() => void metrics.refetch()}
          testId="metrics-error"
        />
      ) : metrics.isLoading || !metrics.data ? (
        <LoadingRows rows={4} testId="metrics-loading" />
      ) : (
        <>
          <p className="text-sm text-text-muted" data-testid="metrics-range">
            {metrics.data.range.label} · compared with the period before · as of{' '}
            {formatDateTime(metrics.data.asOf)}
          </p>
          {metrics.data.groups.map((g) => (
            <div key={g.key} className="flex flex-col gap-2" data-testid={`metrics-group-${g.key}`}>
              <h2 className="text-sm font-medium text-text">{g.title}</h2>
              <div className="grid grid-cols-4 gap-3">
                {g.metrics.map((m) => (
                  <MetricCard key={m.key} m={m} />
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

/** Home: platform metrics (when the role may see them) and the sections this role can open. */
export function HomePage() {
  const me = useMe().data!;
  const sections = visibleSections(me.sections).filter((s) => s.key !== 'home');
  return (
    <>
      <PageHeader
        title={`Hello, ${me.name.split(' ')[0]}`}
        description={`You’re signed in as ${ROLE_LABEL[me.role].toLowerCase()}. Every change you make needs a reason and is logged.`}
      />
      {hasPermission(me, 'metrics.view') ? <Metrics /> : null}
      <div className="grid grid-cols-2 gap-4" data-testid="home-sections">
        {sections.map((s) => (
          <Link key={s.key} to={s.path} data-testid={`home-${s.key}`}>
            <Card className="flex h-full flex-col gap-2 hover:bg-surface-muted">
              <div className="flex items-center gap-2">
                <s.icon aria-hidden className="h-4 w-4 text-text" />
                <span className="font-medium text-text">{s.label}</span>
              </div>
              <p className="text-sm text-text-muted">{BLURB[s.key]}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
