import type {
  AdminBrand,
  AdminCampaign,
  AdminCampaignEscrow,
  AdminCampaignPost,
  AdminCampaignQueues,
  AdminSocialAccount,
  CampaignState,
} from '@nexa/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { BRAND_LABEL, CAMPAIGN_LABEL, CAMPAIGN_VARIANT, money } from '@/lib/campaign-labels';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

import { AccountCheckDialog, BrandDialog, CampaignLimitDialog } from './CampaignDialogs';
import { NexaCampaignForm } from './NexaCampaignForm';

/**
 * R14 campaigns: what waits for Nexa (reviews, accounts, posts, views, brands) and the money
 * held for campaigns. Queues, amounts, signals and who may act are all the server's.
 */
const PAGE_SIZE = 25;
const FILTERS = ['view', 'state', 'owner', 'brand'] as const;
type Url = ReturnType<typeof useUrlState<(typeof FILTERS)[number]>>;
type PostQueue = 'decide' | 'views' | 'hold';
type View = 'campaigns' | PostQueue | 'accounts' | 'brands';

const TABS: { key: View; label: string; count?: keyof AdminCampaignQueues }[] = [
  { key: 'campaigns', label: 'Campaigns', count: 'campaigns' },
  { key: 'decide', label: 'Posts to decide', count: 'decide' },
  { key: 'views', label: 'Views to check', count: 'views' },
  { key: 'hold', label: 'On hold' },
  { key: 'accounts', label: 'Accounts', count: 'accounts' },
  { key: 'brands', label: 'Brands', count: 'brands' },
];

function Escrow({ escrow: e, onLimit }: { escrow: AdminCampaignEscrow; onLimit?: () => void }) {
  const item = (label: string, value: string, id: string) => (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums text-text" data-testid={`escrow-${id}`}>
        {value}
      </dd>
    </div>
  );
  return (
    <Card data-testid="campaigns-escrow">
      <dl className="grid grid-cols-5 gap-4">
        {item('Held for campaigns', money(e.held), 'held')}
        {item('Kept for approved posts', money(e.kept), 'kept')}
        {item('Paid to creators', money(e.spent), 'spent')}
        {item('Sent back to owners', money(e.refunded), 'refunded')}
        {item('Nexa’s own, left this month', money(e.marketingLeft), 'marketing')}
      </dl>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-border pt-4">
        <p className="text-sm text-text-muted" data-testid="escrow-limit">
          Nexa’s own campaigns can use up to {money(e.marketingLimit)} a month.
        </p>
        {onLimit ? (
          <Button variant="secondary" size="sm" onClick={onLimit} data-testid="campaign-limit-open">
            Change limit
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/** What every list here shares: paging from the URL. */
const paging = (
  url: Url,
  list: {
    data?: { nextCursor: string | null };
    isLoading: boolean;
    isFetching: boolean;
    error: unknown;
    refetch: () => unknown;
  },
) => ({
  isLoading: list.isLoading,
  isFetching: list.isFetching && !list.isLoading,
  error: list.error,
  onRetry: () => void list.refetch(),
  total: undefined,
  pageNumber: url.pageNumber,
  pageSize: PAGE_SIZE,
  hasNext: !!list.data?.nextCursor,
  onNext: () => {
    if (list.data?.nextCursor) url.nextPage(list.data.nextCursor);
  },
  onPrev: url.prevPage,
  hiddenColumns: url.hiddenColumns,
  onHiddenColumnsChange: url.setHiddenColumns,
});

const c = createColumnHelper<typeof tableKitFeatures, AdminCampaign>();
const campaignColumns = [
  c.accessor('title', {
    header: 'Campaign',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.title || 'Untitled'}</span>
        <span className="text-xs text-text-muted">{row.original.typeLabel}</span>
      </div>
    ),
  }),
  c.accessor((r) => r.owner.name, { id: 'owner', header: 'Owner' }),
  c.accessor('state', {
    header: 'State',
    cell: ({ row }) => (
      <Badge variant={CAMPAIGN_VARIANT[row.original.state]}>{row.original.stateLabel}</Badge>
    ),
  }),
  c.accessor('payLabel', { header: 'Pays' }),
  c.accessor((r) => money(r.quote.budget), {
    id: 'budget',
    header: 'Budget',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  c.accessor('createdAt', {
    header: 'Created',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

function Campaigns({ url }: { url: Url }) {
  const navigate = useNavigate();
  const query = {
    state: (url.values.state || undefined) as CampaignState | undefined,
    owner: (url.values.owner || undefined) as 'seller' | 'brand' | 'nexa' | undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.campaigns(query),
    queryFn: ({ signal }) => adminApi.listCampaigns(query, { signal }),
    placeholderData: keepPreviousData,
  });
  return (
    <DataTable
      testId="campaigns-table"
      columns={campaignColumns}
      data={list.data?.data}
      getRowId={(r) => r.id}
      {...paging(url, list)}
      filtered={!!(url.values.state || url.values.owner)}
      onClearFilters={() => url.update({ state: null, owner: null })}
      emptyTitle="No campaigns here"
      onRowClick={(r) => navigate(`/campaigns/${encodeURIComponent(r.id)}`)}
      toolbar={
        <div className="flex gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="campaigns-state">State</Label>
            <Select
              id="campaigns-state"
              value={url.values.state}
              onChange={(e) => url.update({ state: e.target.value || null })}
              data-testid="campaigns-filter-state">
              <option value="">All</option>
              {Object.entries(CAMPAIGN_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="campaigns-owner">Owner</Label>
            <Select
              id="campaigns-owner"
              value={url.values.owner}
              onChange={(e) => url.update({ owner: e.target.value || null })}
              data-testid="campaigns-filter-owner">
              <option value="">All</option>
              <option value="seller">Sellers</option>
              <option value="brand">Brands</option>
              <option value="nexa">Nexa</option>
            </Select>
          </div>
        </div>
      }
    />
  );
}

const p = createColumnHelper<typeof tableKitFeatures, AdminCampaignPost>();
const postColumns = [
  p.accessor((r) => r.account.handle, {
    id: 'account',
    header: 'Account',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">@{row.original.account.handle}</span>
        <span className="text-xs text-text-muted">{row.original.account.platformLabel}</span>
      </div>
    ),
  }),
  p.accessor((r) => r.campaign.title, { id: 'campaign', header: 'Campaign' }),
  p.accessor((r) => r.signals.length, {
    id: 'signals',
    header: 'Signals',
    cell: ({ getValue }) =>
      getValue() ? (
        <Badge variant="warning">{getValue()}</Badge>
      ) : (
        <span className="text-text-muted">None</span>
      ),
  }),
  p.accessor((r) => (r.earnings ? money(r.earnings) : `Up to ${money(r.reserve)}`), {
    id: 'pay',
    header: 'Pay',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  p.accessor('submittedAt', {
    header: 'Submitted',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];
const EMPTY: Record<PostQueue, string> = {
  decide: 'No posts to decide',
  views: 'No views to check',
  hold: 'Nothing on hold',
};

function Posts({ url, queue }: { url: Url; queue: PostQueue }) {
  const navigate = useNavigate();
  const query = { queue, cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.campaignPosts(query),
    queryFn: ({ signal }) => adminApi.listCampaignPosts(query, { signal }),
  });
  return (
    <DataTable
      testId="campaign-posts-table"
      columns={postColumns}
      data={list.data?.data}
      getRowId={(r) => r.id}
      {...paging(url, list)}
      filtered={false}
      emptyTitle={EMPTY[queue]}
      onRowClick={(r) => navigate(`/campaigns/posts/${encodeURIComponent(r.id)}`)}
    />
  );
}

const a = createColumnHelper<typeof tableKitFeatures, AdminSocialAccount>();
const accountColumns = [
  a.accessor('handle', {
    header: 'Account',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">@{row.original.handle}</span>
        <span className="text-xs text-text-muted">{row.original.platformLabel}</span>
      </div>
    ),
  }),
  a.accessor('person', { header: 'Person' }),
  a.accessor('code', { header: 'Code to look for', cell: ({ getValue }) => getValue() ?? '—' }),
  a.accessor('createdAt', { header: 'Added', cell: ({ getValue }) => formatDateTime(getValue()) }),
];

function Accounts({ url, canVerify }: { url: Url; canVerify: boolean }) {
  const [open, setOpen] = useState<AdminSocialAccount | null>(null);
  const query = { cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.campaignAccounts(query),
    queryFn: ({ signal }) => adminApi.listSocialAccounts(query, { signal }),
  });
  return (
    <>
      <DataTable
        testId="campaign-accounts-table"
        columns={accountColumns}
        data={list.data?.data}
        getRowId={(r) => r.id}
        {...paging(url, list)}
        filtered={false}
        emptyTitle="No accounts to check"
        onRowClick={canVerify ? setOpen : undefined}
      />
      {open ? <AccountCheckDialog account={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const b = createColumnHelper<typeof tableKitFeatures, AdminBrand>();
const brandColumns = [
  b.accessor('name', { header: 'Brand', enableHiding: false }),
  b.accessor((r) => `${r.contactName}, ${r.contactRole}`, { id: 'contact', header: 'Contact' }),
  b.accessor('cacNumber', { header: 'CAC number', cell: ({ getValue }) => getValue() ?? 'None' }),
  b.accessor('identityVerified', {
    header: 'Identity',
    cell: ({ getValue }) => (getValue() ? 'Verified' : 'Not verified'),
  }),
  b.accessor('state', {
    header: 'State',
    cell: ({ getValue }) => (
      <Badge variant={BRAND_LABEL[getValue()].variant}>{BRAND_LABEL[getValue()].label}</Badge>
    ),
  }),
  b.accessor('appliedAt', {
    header: 'Applied',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

function Brands({ url, canReview }: { url: Url; canReview: boolean }) {
  const [open, setOpen] = useState<AdminBrand | null>(null);
  const query = {
    state: (url.values.brand || undefined) as AdminBrand['state'] | undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.campaignBrands(query),
    queryFn: ({ signal }) => adminApi.listBrands(query, { signal }),
  });
  return (
    <>
      <DataTable
        testId="campaign-brands-table"
        columns={brandColumns}
        data={list.data?.data}
        getRowId={(r) => r.id}
        {...paging(url, list)}
        filtered={!!url.values.brand}
        onClearFilters={() => url.update({ brand: null })}
        emptyTitle="No brands here"
        onRowClick={setOpen}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="campaign-brand-state">State</Label>
            <Select
              id="campaign-brand-state"
              value={url.values.brand}
              onChange={(e) => url.update({ brand: e.target.value || null })}
              data-testid="campaign-brands-filter">
              <option value="">All</option>
              {(['pending', 'approved', 'rejected'] as const).map((s) => (
                <option key={s} value={s}>
                  {BRAND_LABEL[s].label}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      {open ? (
        <BrandDialog brand={open} canReview={canReview} onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}

/** /campaigns (`?view=decide|views|hold|accounts|brands`). */
export function CampaignsPage() {
  const url = useUrlState(FILTERS);
  const me = useMe().data;
  const [proposing, setProposing] = useState(false);
  const [settingLimit, setSettingLimit] = useState(false);
  const view = TABS.find((t) => t.key === url.values.view)?.key ?? 'campaigns';
  // The same first page as the Campaigns tab: queue counts and the money held.
  const overview = useQuery({
    queryKey: queryKeys.campaigns({ overview: true }),
    queryFn: ({ signal }) => adminApi.listCampaigns({ limit: 10 }, { signal }),
  });
  const canPropose = hasPermission(me, 'campaigns.propose');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Campaigns"
        description="Owners pay the whole budget first, and Nexa holds it. Creators are paid from it only for approved posts whose views someone here has checked."
        actions={
          canPropose ? (
            <Button onClick={() => setProposing(true)} data-testid="campaigns-propose">
              <Plus aria-hidden className="h-4 w-4" /> New Nexa campaign
            </Button>
          ) : null
        }
      />
      {overview.data ? (
        <Escrow
          escrow={overview.data.escrow}
          onLimit={hasPermission(me, 'campaigns.limit') ? () => setSettingLimit(true) : undefined}
        />
      ) : null}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Campaigns">
        {TABS.map((t) => (
          <Button
            key={t.key}
            role="tab"
            aria-selected={view === t.key}
            size="sm"
            variant={view === t.key ? 'primary' : 'secondary'}
            onClick={() =>
              url.update({
                view: t.key === 'campaigns' ? null : t.key,
                state: null,
                owner: null,
                brand: null,
              })
            }
            data-testid={`campaigns-tab-${t.key}`}>
            {t.label}
            {t.count && overview.data?.queues[t.count] ? ` (${overview.data.queues[t.count]})` : ''}
          </Button>
        ))}
      </div>
      {view === 'campaigns' ? (
        <Campaigns url={url} />
      ) : view === 'accounts' ? (
        <Accounts url={url} canVerify={hasPermission(me, 'campaigns.review')} />
      ) : view === 'brands' ? (
        <Brands url={url} canReview={hasPermission(me, 'campaigns.review')} />
      ) : (
        <Posts key={view} url={url} queue={view} />
      )}
      {settingLimit && overview.data ? (
        <CampaignLimitDialog escrow={overview.data.escrow} onClose={() => setSettingLimit(false)} />
      ) : null}
      {canPropose && proposing ? (
        <Dialog open onOpenChange={(o) => !o && setProposing(false)}>
          <DialogContent
            title="New Nexa campaign"
            description="Paid from the marketing budget. Someone else must approve it before it goes live."
            testId="nexa-campaign-dialog">
            <NexaCampaignForm onClose={() => setProposing(false)} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
