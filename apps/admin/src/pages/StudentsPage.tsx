import type { AdminStudentVerification, StudentVerificationsQuery } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft, FileText } from 'lucide-react';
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
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const FILTERS = ['status'] as const;
type Check = AdminStudentVerification;

const STATUS: Record<
  Check['status'],
  { label: string; variant: 'neutral' | 'warning' | 'success' | 'error' }
> = {
  not_started: { label: 'Not started', variant: 'neutral' },
  pending: { label: 'Waiting', variant: 'warning' },
  verified: { label: 'Verified', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'error' },
  expired: { label: 'Expired', variant: 'neutral' },
};
const METHOD: Record<Check['method'], string> = { email: 'School email', id_upload: 'Student ID' };
const DOCUMENT: Record<Check['documents'][number]['kind'], string> = {
  student_id_front: 'Front of the student ID',
  admission_letter: 'Admission letter',
};

function StudentStatus({ status }: { status: Check['status'] }) {
  return (
    <Badge variant={STATUS[status].variant} data-testid="student-status">
      {STATUS[status].label}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, Check>();
const columns = [
  h.accessor((v) => v.user.name, {
    id: 'student',
    header: 'Student',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.user.name}</span>
        <span className="text-xs text-text-muted">
          {row.original.user.username ? `@${row.original.user.username}` : '—'}
        </span>
      </div>
    ),
  }),
  h.accessor((v) => v.campus.shortName, { id: 'campus', header: 'Campus' }),
  h.accessor('method', { header: 'How', cell: ({ getValue }) => METHOD[getValue()] }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => <StudentStatus status={getValue()} />,
  }),
  h.accessor('submittedAt', {
    id: 'submitted',
    header: 'Sent',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

/** R7: student checks, ID uploads waiting for a person first. Support and super-admin. */
export function StudentsPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const status = url.values.status || 'pending';
  const query: StudentVerificationsQuery = {
    status: status === 'all' ? undefined : (status as StudentVerificationsQuery['status']),
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.students(query),
    queryFn: ({ signal }) => adminApi.listStudentVerifications(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Student checks"
        description="School emails are checked automatically. Student IDs need a person, within 2 working days."
      />
      <DataTable
        testId="students-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(v) => v.id}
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
        emptyTitle={status === 'pending' ? 'No student IDs waiting' : 'No checks here'}
        onRowClick={(v) => navigate(`/students/${encodeURIComponent(v.id)}`)}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="students-status">Status</Label>
            <Select
              id="students-status"
              value={status}
              onChange={(e) =>
                url.update({ status: e.target.value === 'pending' ? null : e.target.value })
              }
              data-testid="students-filter-status">
              <option value="pending">Waiting</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
              <option value="all">All</option>
            </Select>
          </div>
        }
      />
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text">{children}</dd>
    </div>
  );
}

/** Opening an ID asks for a reason (audited); the link is private and lasts 5 minutes. */
function DocumentRow({ check, doc }: { check: Check; doc: Check['documents'][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-center justify-between gap-2 py-2 text-sm">
      <span className="text-text">{DOCUMENT[doc.kind]}</span>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setOpen(true)}
        data-testid={`student-doc-${doc.kind}`}>
        <FileText aria-hidden className="h-4 w-4" /> Open
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={`Open: ${DOCUMENT[doc.kind]}`}
        description="The file opens in a new tab with a link that works for 5 minutes. Opening it is logged with your reason."
        confirmLabel="Open"
        testId={`student-doc-${doc.kind}-dialog`}
        onConfirm={async (reason) => {
          const link = await adminApi.studentDocumentUrl(check.id, doc.id, { reason });
          window.open(link.url, '_blank', 'noopener,noreferrer');
        }}
      />
    </li>
  );
}

export function StudentCheckPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const check = useQuery({
    queryKey: queryKeys.student(id),
    queryFn: () => adminApi.getStudentVerification(id),
  });
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const decide = useMutation({
    mutationFn: (v: {
      decision: 'approve' | 'reject';
      reason: string;
      message: string;
      version: number;
    }) =>
      v.decision === 'approve'
        ? adminApi.approveStudent(id, { reason: v.reason, expectedVersion: v.version })
        : adminApi.rejectStudent(id, {
            reason: v.reason,
            studentMessage: v.message,
            expectedVersion: v.version,
          }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.student(id), updated);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'students', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'campuses'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (check.isLoading) return <LoadingRows testId="student-loading" />;
  if (check.error || !check.data) {
    return (
      <ErrorState error={check.error} onRetry={() => void check.refetch()} testId="student-error" />
    );
  }
  const v = check.data;

  return (
    <div className="flex flex-col gap-6" data-testid="student-detail">
      <Link to="/students" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Student checks
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{v.user.name}</h1>
            <StudentStatus status={v.status} />
          </div>
          <p className="text-sm text-text-muted">
            {METHOD[v.method]} · {v.campus.shortName} · sent {formatDateTime(v.submittedAt)}
          </p>
        </div>
        <div className="flex gap-2">
          {v.can.approve ? (
            <Button onClick={() => setDecision('approve')} data-testid="student-approve">
              Approve
            </Button>
          ) : null}
          {v.can.reject ? (
            <Button
              variant="secondary"
              onClick={() => setDecision('reject')}
              data-testid="student-reject">
              Reject
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Check against the ID</h2>
          <dl className="divide-y divide-border text-sm" data-testid="student-facts">
            <Fact label="Name on the profile">{v.nameOnProfile}</Fact>
            <Fact label="School">{v.campus.name}</Fact>
            {v.maskedEmail ? <Fact label="School email">{v.maskedEmail}</Fact> : null}
            <Fact label="Says they’re 18 or older">
              {v.adult ? 'Yes' : 'No (payouts wait for an adult)'}
            </Fact>
            {v.expiresAt ? <Fact label="Lasts until">{formatDateTime(v.expiresAt)}</Fact> : null}
          </dl>
          {v.can.approve ? (
            <p className="mt-3 text-sm text-text-muted">
              Approve only if the name and the school on the ID match these. If a name is close but
              not the same, reject and say what to send.
            </p>
          ) : null}
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Documents</h2>
          {v.documents.length ? (
            <ul className="divide-y divide-border" data-testid="student-documents">
              {v.documents.map((d) => (
                <DocumentRow key={d.id} check={v} doc={d} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">None: the school email was the check.</p>
          )}
        </Card>
        {v.decidedAt ? (
          <Card className="col-span-2" data-testid="student-decision">
            <h2 className="mb-2 font-medium text-text">Decision</h2>
            <p className="text-sm text-text-muted">
              {formatDateTime(v.decidedAt)} ·{' '}
              {v.decidedBy
                ? `${v.decidedBy.name} (${ROLE_LABEL[v.decidedBy.role]})`
                : 'Automatic check'}
            </p>
            {v.rejectionMessage ? (
              <p className="mt-1 text-sm text-text">Note to the student: {v.rejectionMessage}</p>
            ) : null}
          </Card>
        ) : null}
      </div>

      {decision ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDecision(null)}
          title={decision === 'approve' ? 'Approve this student' : 'Reject this check'}
          description={
            decision === 'approve'
              ? `Their store gets the ${v.campus.shortName} student badge for 12 months.`
              : 'The student sees your note and can try again.'
          }
          confirmLabel={decision === 'approve' ? 'Approve' : 'Reject'}
          destructive={decision === 'reject'}
          note={
            decision === 'reject'
              ? {
                  label: 'Note to the student (they see this)',
                  placeholder:
                    'What to send next, e.g. “The photo is blurry. Take it in daylight.”',
                  min: 10,
                  max: 300,
                }
              : undefined
          }
          testId={`student-${decision}-dialog`}
          onConfirm={(reason, message) =>
            decide.mutateAsync({ decision, reason, message, version: v.version })
          }
          onStale={() => void check.refetch()}
        />
      ) : null}
    </div>
  );
}
