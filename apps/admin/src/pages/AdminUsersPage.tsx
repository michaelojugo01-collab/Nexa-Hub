import { zodResolver } from '@hookform/resolvers/zod';
import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  type AdminAccount,
  type AdminAccountAction,
  type AdminAccountsQuery,
  type AdminRole,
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
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 50;
const ROLES = Object.keys(ROLE_LABEL) as AdminRole[];

type Pending =
  { kind: 'role'; account: AdminAccount } | { kind: AdminAccountAction; account: AdminAccount };

const ACTION_TEXT: Record<
  AdminAccountAction,
  { title: string; description: string; label: string }
> = {
  disable: {
    title: 'Disable',
    description: 'They are signed out at once and can’t sign in until someone enables them again.',
    label: 'Disable',
  },
  enable: {
    title: 'Enable',
    description: 'They can sign in again with their current role.',
    label: 'Enable',
  },
  'reset-two-step': {
    title: 'Reset two-step sign-in',
    description:
      'They are signed out and set up two-step sign-in again the next time they sign in.',
    label: 'Reset',
  },
};

/** F12 Part C: who can use this panel. Super-admin only; you can’t change your own access. */
export function AdminUsersPage() {
  const url = useUrlState([] as const);
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [role, setRole] = useState<AdminRole>('support');
  const query: AdminAccountsQuery = { cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.adminAccounts(query),
    queryFn: ({ signal }) => adminApi.listAdminAccounts(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'admin-users'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };
  const change = useMutation({
    mutationFn: (v: { pending: Pending; reason: string; role: AdminRole }) =>
      v.pending.kind === 'role'
        ? adminApi.changeAdminRole(v.pending.account.id, {
            role: v.role,
            reason: v.reason,
            expectedVersion: v.pending.account.version,
          })
        : adminApi.adminAccountAction(v.pending.account.id, v.pending.kind, {
            reason: v.reason,
            expectedVersion: v.pending.account.version,
          }),
    onSuccess: refresh,
  });

  const h = createColumnHelper<typeof tableKitFeatures, AdminAccount>();
  const columns = [
    h.accessor('name', {
      header: 'Name',
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-medium">
            {row.original.name}
            {row.original.isYou ? <span className="text-text-muted"> (you)</span> : null}
          </span>
          <span className="text-xs text-text-muted">{row.original.email}</span>
        </div>
      ),
    }),
    h.accessor('role', { header: 'Role', cell: ({ getValue }) => ROLE_LABEL[getValue()] }),
    h.accessor('status', {
      header: 'Status',
      cell: ({ row }) => (
        <span className="flex gap-1" data-testid={`admin-status-${row.original.id}`}>
          <Badge variant={row.original.status === 'active' ? 'success' : 'error'}>
            {row.original.status === 'active' ? 'Active' : 'Disabled'}
          </Badge>
          {row.original.twoStep === 'reset_pending' ? (
            <Badge variant="warning">Two-step to set up</Badge>
          ) : null}
        </span>
      ),
    }),
    h.accessor('lastSignInAt', {
      header: 'Last sign-in',
      cell: ({ getValue }) => formatDateTime(getValue()),
    }),
    h.display({
      id: 'actions',
      header: '',
      cell: ({ row }) => {
        const a = row.original;
        const items: [Pending['kind'], string, boolean][] = [
          ['role', 'Change role', a.can.changeRole],
          ['reset-two-step', 'Reset two-step', a.can.resetTwoStep],
          ['disable', 'Disable', a.can.disable],
          ['enable', 'Enable', a.can.enable],
        ];
        const allowed = items.filter(([, , ok]) => ok);
        return (
          <div className="flex flex-wrap justify-end gap-1">
            {allowed.map(([kind, label]) => (
              <Button
                key={kind}
                size="sm"
                variant={kind === 'disable' ? 'destructive' : 'secondary'}
                onClick={() => {
                  setRole(a.role);
                  setPending({ kind, account: a } as Pending);
                }}
                aria-label={`${label}: ${a.name}`}
                data-testid={`admin-${kind}-${a.id}`}>
                {label}
              </Button>
            ))}
          </div>
        );
      },
    }),
  ];

  const text = pending && pending.kind !== 'role' ? ACTION_TEXT[pending.kind] : null;
  return (
    <>
      <PageHeader
        title="Admin users"
        description="Who can use this panel. A change signs the person out. Nexa always keeps at least one active super-admin, and nobody can change their own access."
        actions={
          <Button onClick={() => setAdding(true)} data-testid="admin-users-add">
            <Plus aria-hidden className="h-4 w-4" /> Add an admin
          </Button>
        }
      />
      <DataTable
        testId="admin-users-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(a) => a.id}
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
        filtered={false}
        emptyTitle="No admins"
        onClearFilters={() => {}}
      />
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent
          title="Add an admin"
          description="They sign in with their email and set up two-step sign-in the first time."
          testId="admin-add-dialog">
          <AddForm onClose={() => setAdding(false)} onSaved={refresh} />
        </DialogContent>
      </Dialog>
      {pending ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={
            pending.kind === 'role'
              ? `Change ${pending.account.name}’s role`
              : `${text!.title}: ${pending.account.name}`
          }
          description={
            pending.kind === 'role'
              ? 'They are signed out and see only what the new role allows when they sign in again.'
              : text!.description
          }
          confirmLabel={pending.kind === 'role' ? 'Change role' : text!.label}
          destructive={pending.kind === 'disable'}
          typedConfirmation={pending.kind === 'disable' ? pending.account.name : undefined}
          testId={`admin-${pending.kind}-dialog`}
          onConfirm={(reason) => change.mutateAsync({ pending, reason, role })}
          onStale={() => void list.refetch()}>
          {pending.kind === 'role' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="admin-role">New role</Label>
              <Select
                id="admin-role"
                value={role}
                onChange={(e) => setRole(e.target.value as AdminRole)}
                data-testid="admin-role-select">
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </ReasonDialog>
      ) : null}
    </>
  );
}

const addSchema = z.object({
  name: z.string().trim().min(2, 'Write their name.').max(80),
  email: z.string().trim().email('Write a valid email address.'),
  role: z.enum(['support', 'moderator', 'finance', 'super_admin']),
  reason: z
    .string()
    .trim()
    .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
    .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
});
type AddValues = z.infer<typeof addSchema>;

function AddForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [serverError, setServerError] = useState<unknown>(null);
  const form = useForm<AddValues>({
    resolver: zodResolver(addSchema),
    defaultValues: { name: '', email: '', role: 'support', reason: '' },
  });
  const e = form.formState.errors;
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      await adminApi.createAdminAccount(v);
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
      <div className="flex flex-col gap-1">
        <Label htmlFor="admin-add-name">Name</Label>
        <Input id="admin-add-name" data-testid="admin-add-name" {...form.register('name')} />
        {error('admin-add-name', e.name?.message)}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="admin-add-email">Work email</Label>
        <Input
          id="admin-add-email"
          type="email"
          data-testid="admin-add-email"
          {...form.register('email')}
        />
        {error('admin-add-email', e.email?.message)}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="admin-add-role">Role</Label>
        <Select id="admin-add-role" data-testid="admin-add-role" {...form.register('role')}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="admin-add-reason">Reason (goes in the audit log)</Label>
        <Textarea
          id="admin-add-reason"
          data-testid="admin-add-reason"
          {...form.register('reason')}
        />
        {error('admin-add-reason', e.reason?.message)}
      </div>
      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="admin-add-error">
          {errorMessage(serverError)}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={form.formState.isSubmitting}
          data-testid="admin-add-confirm">
          {form.formState.isSubmitting ? 'Saving…' : 'Add admin'}
        </Button>
      </div>
    </form>
  );
}
