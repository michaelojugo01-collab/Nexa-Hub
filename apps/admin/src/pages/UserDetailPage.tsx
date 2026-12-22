import type {
  AdminRevealedValue,
  AdminRevealRequest,
  AdminUserAction,
  AdminUserDetail,
} from '@nexa/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { ReasonDialog } from '@/components/ReasonDialog';
import { UserMembershipsCard } from '@/pages/MembershipsPage';
import { ErrorState, LoadingRows } from '@/components/states';
import { StatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { formatDate, formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';

type Field = AdminRevealRequest['field'];
const FIELD_LABEL: Record<Field, string> = {
  phone: 'phone number',
  email: 'email address',
  bank_account: 'bank account number',
};

const ACTIONS: Record<
  AdminUserAction,
  { label: string; title: string; body: string; destructive: boolean; typed: boolean }
> = {
  restrict: {
    label: 'Restrict',
    title: 'Restrict this account',
    body: 'They can still sign in and buy, but can’t publish or upload until reinstated.',
    destructive: true,
    typed: false,
  },
  suspend: {
    label: 'Suspend',
    title: 'Suspend this account',
    body: 'They are signed out everywhere and can’t sign in until reinstated.',
    destructive: true,
    typed: true,
  },
  reinstate: {
    label: 'Reinstate',
    title: 'Reinstate this account',
    body: 'The account goes back to normal.',
    destructive: false,
    typed: false,
  },
};

/** Masked by default; a reveal needs a reason, is audited and hides again after 60 s. */
function RevealableField({
  label,
  masked,
  field,
  canReveal,
  userId,
}: {
  label: string;
  masked: string;
  field: Field;
  canReveal: boolean;
  userId: string;
}) {
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState<AdminRevealedValue | null>(null);
  useEffect(() => {
    if (!revealed) return;
    const ms = Math.max(0, new Date(revealed.expiresAt).getTime() - Date.now());
    const t = window.setTimeout(() => setRevealed(null), ms);
    return () => window.clearTimeout(t);
  }, [revealed]);

  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="flex items-center gap-2 text-sm text-text">
        <span data-testid={`user-${field}`}>{revealed ? revealed.value : masked}</span>
        {revealed ? (
          <Badge variant="warning">Shown for 60 s</Badge>
        ) : canReveal ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setOpen(true)}
            aria-label={`Reveal ${FIELD_LABEL[field]}`}
            data-testid={`reveal-${field}`}>
            <Eye aria-hidden className="h-4 w-4" /> Reveal
          </Button>
        ) : null}
      </dd>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={`Reveal the ${FIELD_LABEL[field]}`}
        description="Only when you need it for this case. The reveal is logged with your reason."
        confirmLabel="Reveal"
        testId={`reveal-${field}-dialog`}
        onConfirm={async (reason) =>
          setRevealed(await adminApi.revealUserField(userId, { field, reason }))
        }
      />
    </div>
  );
}

const EVENT_LABEL: Record<AdminUserDetail['compliance']['tierHistory'][number]['type'], string> = {
  tier1_verified: 'BVN/NIN verified',
  tier1_failed: 'BVN/NIN check failed',
  tier1_manual_review: 'BVN/NIN sent for a manual check',
  tier1_rejected: 'BVN/NIN rejected',
  tier2_submitted: 'Documents sent',
  tier2_approved: 'Documents approved',
  tier2_rejected: 'Documents rejected',
};

/** F13: verification tier, accepted documents, consents and any scheduled deletion (all server facts). */
function ComplianceCards({ u }: { u: AdminUserDetail }) {
  const c = u.compliance;
  return (
    <div className="grid grid-cols-2 gap-4" data-testid="user-compliance">
      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-medium text-text">Identity verification</h2>
          <Badge variant={c.tier > 0 ? 'success' : 'neutral'} data-testid="user-tier">
            Tier {c.tier}
          </Badge>
        </div>
        {c.deletesAt ? (
          <p className="mb-2 text-sm text-error" data-testid="user-deletes-at">
            Account scheduled for deletion on {formatDate(c.deletesAt)}.
          </p>
        ) : null}
        {c.tierHistory.length ? (
          <ol className="flex flex-col gap-2 text-sm" data-testid="user-tier-history">
            {c.tierHistory.map((e, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="text-text">
                  {EVENT_LABEL[e.type]}
                  {e.note ? <span className="text-text-muted"> · {e.note}</span> : null}
                </span>
                <span className="text-xs text-text-muted">{formatDateTime(e.at)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-text-muted">No checks yet.</p>
        )}
      </Card>
      <Card>
        <h2 className="mb-2 font-medium text-text">Accepted documents</h2>
        {c.acceptances.length ? (
          <ul className="divide-y divide-border text-sm" data-testid="user-acceptances">
            {c.acceptances.map((a) => (
              <li key={`${a.documentId}-${a.version}`} className="flex justify-between gap-2 py-2">
                <span className="text-text">
                  {a.title} <span className="text-text-muted">v{a.version}</span>
                </span>
                <span className="text-xs text-text-muted">
                  {formatDateTime(a.acceptedAt)}
                  {a.appVersion ? ` · app ${a.appVersion}` : ''}
                  {a.device ? ` · ${a.device}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">Nothing accepted yet.</p>
        )}
        <h3 className="mb-1 mt-4 text-sm font-medium text-text">Consents</h3>
        <ul className="text-sm" data-testid="user-consents">
          {c.consents.map((x) => (
            <li key={x.key} className="flex justify-between py-1">
              <span className="text-text">{x.title}</span>
              <span className="text-text-muted">{x.granted ? 'On' : 'Off'}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export function UserDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const user = useQuery({ queryKey: queryKeys.user(id), queryFn: () => adminApi.getUser(id) });
  const canMakeAmbassador = hasPermission(useMe().data, 'ambassadors.manage');
  const [action, setAction] = useState<AdminUserAction | null>(null);
  const act = useMutation({
    mutationFn: ({ a, reason, version }: { a: AdminUserAction; reason: string; version: number }) =>
      adminApi.userAction(id, a, { reason, expectedVersion: version }),
    onSuccess: (detail) => {
      queryClient.setQueryData(queryKeys.user(id), detail);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (user.isLoading) return <LoadingRows testId="user-loading" />;
  if (user.error || !user.data) {
    return (
      <ErrorState error={user.error} onRetry={() => void user.refetch()} testId="user-error" />
    );
  }
  const u: AdminUserDetail = user.data;
  const name = u.displayName ?? u.username ?? u.id;
  const confirmName = u.username ?? u.id;

  return (
    <div className="flex flex-col gap-6" data-testid="user-detail">
      <Link to="/users" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Users & sellers
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{name}</h1>
            <StatusBadge status={u.status} testId="user-status" />
          </div>
          <p className="text-sm text-text-muted">
            {u.username ? `@${u.username} · ` : ''}
            {u.id} · {u.roles.includes('seller') ? 'Seller' : 'Buyer'} · joined{' '}
            {formatDate(u.joinedAt)}
          </p>
          {u.statusReason ? (
            <p className="text-sm text-text" data-testid="user-status-reason">
              Reason: {u.statusReason}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          {canMakeAmbassador ? (
            <Button asChild variant="secondary">
              <Link
                to={`/ambassadors?add=${encodeURIComponent(u.id)}`}
                data-testid="user-ambassador">
                Make an ambassador
              </Link>
            </Button>
          ) : null}
          {(Object.keys(ACTIONS) as AdminUserAction[])
            .filter((a) => u.can[a])
            .map((a) => (
              <Button
                key={a}
                variant={ACTIONS[a].destructive ? 'destructive' : 'primary'}
                onClick={() => setAction(a)}
                data-testid={`user-${a}`}>
                {ACTIONS[a].label}
              </Button>
            ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Contact</h2>
          <dl className="divide-y divide-border">
            <RevealableField
              label="Phone"
              field="phone"
              masked={u.phone?.masked ?? '—'}
              canReveal={u.can.revealContact && !!u.phone}
              userId={u.id}
            />
            <RevealableField
              label="Email"
              field="email"
              masked={u.email?.masked ?? '—'}
              canReveal={u.can.revealContact && !!u.email}
              userId={u.id}
            />
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Activity</h2>
          <dl className="divide-y divide-border text-sm">
            {[
              ['Last active', formatDateTime(u.lastActiveAt)],
              ['Orders', String(u.ordersCount)],
              ['Sales', String(u.salesCount)],
              ['Products', String(u.productsCount)],
              ['Open disputes', String(u.openDisputes)],
              // R4: strikes from listings removed for counterfeits or copied photos.
              ...(u.roles.includes('seller') ? [['Strikes', String(u.strikes ?? 0)]] : []),
              ['Store', u.store ? `${u.store.name} (/${u.store.slug})` : '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2">
                <dt className="text-text-muted">{k}</dt>
                <dd className="text-text">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        {u.bankAccount ? (
          <Card>
            <h2 className="mb-2 font-medium text-text">Payout account</h2>
            <dl className="divide-y divide-border">
              <div className="flex justify-between py-2 text-sm">
                <dt className="text-text-muted">Bank</dt>
                <dd className="text-text">{u.bankAccount.bankName}</dd>
              </div>
              <RevealableField
                label="Account number"
                field="bank_account"
                masked={u.bankAccount.accountNumber.masked}
                canReveal={u.can.revealBank}
                userId={u.id}
              />
            </dl>
          </Card>
        ) : null}
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-medium text-text">Status history</h2>
            <Link
              to={`/audit-log?targetType=user&targetId=${encodeURIComponent(u.id)}`}
              className="text-sm text-accent"
              data-testid="user-audit-link">
              See the audit log
            </Link>
          </div>
          {u.statusHistory.length === 0 ? (
            <p className="text-sm text-text-muted" data-testid="user-history-empty">
              No changes yet.
            </p>
          ) : (
            <ol className="flex flex-col gap-3" data-testid="user-history">
              {u.statusHistory.map((h, i) => (
                <li key={i} className="flex flex-col gap-1 text-sm">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={h.status} />
                    <span className="text-text-muted">
                      {formatDateTime(h.at)} · {h.by.name} ({ROLE_LABEL[h.by.role]})
                    </span>
                  </div>
                  <p className="text-text">{h.reason}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <ComplianceCards u={u} />
      <UserMembershipsCard userId={u.id} />
      {action ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setAction(null)}
          title={ACTIONS[action].title}
          description={ACTIONS[action].body}
          confirmLabel={ACTIONS[action].label}
          destructive={ACTIONS[action].destructive}
          typedConfirmation={ACTIONS[action].typed ? confirmName : undefined}
          testId={`user-${action}-dialog`}
          onConfirm={(reason) => act.mutateAsync({ a: action, reason, version: u.version })}
          onStale={() => void user.refetch()}
        />
      ) : null}
    </div>
  );
}
