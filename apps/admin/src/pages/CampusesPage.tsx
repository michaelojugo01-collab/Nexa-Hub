import type {
  AdminCampus,
  AdminCampusesQuery,
  AdminCampusUpdate,
  CampusType,
  PickupPointKind,
} from '@nexa/api-contract';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

const PAGE_SIZE = 25;

const TYPE: Record<CampusType, string> = {
  university: 'University',
  polytechnic: 'Polytechnic',
  college_of_education: 'College of education',
};
const KIND: Record<PickupPointKind, string> = {
  gate: 'Gate',
  faculty: 'Faculty',
  library: 'Library',
  student_centre: 'Student centre',
  other_public: 'Another public place',
};
type Point = AdminCampus['pickupPoints'][number];
const POINT_STATUS: Record<
  Point['status'],
  { label: string; variant: 'success' | 'warning' | 'neutral' }
> = {
  approved: { label: 'Offered to buyers', variant: 'success' },
  suggested: { label: 'Suggested', variant: 'warning' },
  rejected: { label: 'Not offered', variant: 'neutral' },
};

const h = createColumnHelper<typeof tableKitFeatures, AdminCampus>();
const columns = [
  h.accessor('shortName', {
    id: 'campus',
    header: 'Campus',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.shortName}</span>
        <span className="text-xs text-text-muted">{row.original.name}</span>
      </div>
    ),
  }),
  h.accessor('type', { header: 'Type', cell: ({ getValue }) => TYPE[getValue()] }),
  h.accessor((c) => c.city, { id: 'city', header: 'Where' }),
  h.accessor((c) => c.emailDomains, {
    id: 'domains',
    header: 'Email domains',
    cell: ({ getValue }) => <DomainSummary domains={getValue() ?? []} />,
  }),
  h.accessor((c) => c.pickupPoints, {
    id: 'points',
    header: 'Pickup points',
    cell: ({ getValue }) =>
      getValue().some((p) => p.status === 'suggested') ? (
        <Badge variant="warning">Suggestion waiting</Badge>
      ) : (
        <span className="text-text-muted">—</span>
      ),
  }),
  h.accessor('verifiedStudents', { id: 'students', header: 'Verified students' }),
];

function DomainSummary({ domains }: { domains: { domain: string; confirmed: boolean }[] }) {
  if (!domains.length) return <span className="text-text-muted">None</span>;
  return domains.some((d) => !d.confirmed) ? (
    <Badge variant="warning">To confirm</Badge>
  ) : (
    <Badge variant="success">Confirmed</Badge>
  );
}

/** R7: every campus, its school email domains and pickup points. Super-admin. */
export function CampusesPage() {
  const url = useUrlState(['q'] as const);
  const navigate = useNavigate();
  const me = useMe().data;
  const [adding, setAdding] = useState(false);
  const query: AdminCampusesQuery = {
    q: url.values.q || undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.campuses(query),
    queryFn: ({ signal }) => adminApi.listCampuses(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Campuses"
        description="Where the student marketplace works. Confirm a school’s email domain only once you know students really get addresses on it."
      />
      {hasPermission(me, 'campuses.manage') ? (
        adding ? (
          <AddCampus
            onCancel={() => setAdding(false)}
            onAdded={(c) => navigate(`/campuses/${encodeURIComponent(c.id)}`)}
          />
        ) : (
          <Button
            className="self-start"
            onClick={() => setAdding(true)}
            data-testid="campus-add-open">
            Add a campus
          </Button>
        )
      ) : null}
      <DataTable
        testId="campuses-table"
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
        filtered={!!url.values.q}
        emptyTitle="No campuses found"
        onClearFilters={() => url.update({ q: null })}
        onRowClick={(c) => navigate(`/campuses/${encodeURIComponent(c.id)}`)}
        toolbar={
          <Field id="campus-q" label="Search">
            <Input
              id="campus-q"
              value={url.values.q}
              onChange={(e) => url.update({ q: e.target.value || null }, false)}
              placeholder="Name or short name"
              data-testid="campuses-search"
            />
          </Field>
        }
      />
    </>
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

function AddCampus({
  onCancel,
  onAdded,
}: {
  onCancel: () => void;
  onAdded: (c: AdminCampus) => void;
}) {
  const queryClient = useQueryClient();
  const states = useQuery({
    queryKey: queryKeys.states,
    queryFn: async () => (await adminApi.listStates()).data,
  });
  const [form, setForm] = useState({
    name: '',
    shortName: '',
    city: '',
    state: '',
    type: 'university' as CampusType,
    domain: '',
  });
  const [asking, setAsking] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  return (
    <Card>
      <h2 className="mb-3 font-medium text-text">Add a campus</h2>
      <form
        className="grid grid-cols-3 gap-3"
        data-testid="campus-add"
        onSubmit={(e) => {
          e.preventDefault();
          setAsking(true);
        }}>
        <Field id="campus-name" label="Full name">
          <Input
            id="campus-name"
            required
            minLength={3}
            maxLength={120}
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            data-testid="campus-add-name"
          />
        </Field>
        <Field id="campus-short" label="Short name">
          <Input
            id="campus-short"
            required
            minLength={2}
            maxLength={16}
            value={form.shortName}
            onChange={(e) => set({ shortName: e.target.value })}
            data-testid="campus-add-short"
          />
        </Field>
        <Field id="campus-type" label="Type">
          <Select
            id="campus-type"
            value={form.type}
            onChange={(e) => set({ type: e.target.value as CampusType })}>
            {(Object.keys(TYPE) as CampusType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="campus-city" label="City or area">
          <Input
            id="campus-city"
            required
            maxLength={80}
            value={form.city}
            onChange={(e) => set({ city: e.target.value })}
            data-testid="campus-add-city"
          />
        </Field>
        <Field id="campus-state" label="State">
          <Select
            id="campus-state"
            required
            value={form.state}
            onChange={(e) => set({ state: e.target.value })}
            data-testid="campus-add-state">
            <option value="">{states.isError ? 'Couldn’t load states' : 'Choose a state'}</option>
            {(states.data ?? []).map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="campus-domain" label="Student email domain (optional)">
          <Input
            id="campus-domain"
            placeholder="live.school.edu.ng"
            value={form.domain}
            onChange={(e) => set({ domain: e.target.value })}
            data-testid="campus-add-domain"
          />
        </Field>
        <div className="col-span-3 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" data-testid="campus-add-submit">
            Add campus
          </Button>
        </div>
      </form>
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Add ${form.shortName.trim()}`}
        description="Students can choose it straight away. The email domain starts as not confirmed."
        confirmLabel="Add campus"
        testId="campus-add-dialog"
        onConfirm={async (reason) => {
          const domain = form.domain.trim();
          const created = await adminApi.createCampus({
            reason,
            name: form.name.trim(),
            shortName: form.shortName.trim(),
            city: form.city.trim(),
            state: form.state,
            type: form.type,
            emailDomains: domain ? [{ domain, confirmed: false }] : [],
          });
          void queryClient.invalidateQueries({ queryKey: ['admin', 'campuses'] });
          void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
          onAdded(created);
        }}
      />
    </Card>
  );
}

/** One change waiting for its reason. */
type Change = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  body: Omit<AdminCampusUpdate, 'reason' | 'expectedVersion'>;
  onSaved?: () => void;
};

export function CampusDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const campus = useQuery({
    queryKey: queryKeys.campus(id),
    queryFn: () => adminApi.getCampus(id),
  });
  const [change, setChange] = useState<Change | null>(null);

  if (campus.isLoading) return <LoadingRows testId="campus-loading" />;
  if (campus.error || !campus.data) {
    return (
      <ErrorState
        error={campus.error}
        onRetry={() => void campus.refetch()}
        testId="campus-error"
      />
    );
  }
  const c = campus.data;

  return (
    <div className="flex flex-col gap-6" data-testid="campus-detail">
      <Link to="/campuses" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Campuses
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-text">{c.shortName}</h1>
        <p className="text-sm text-text-muted">
          {c.name} · {TYPE[c.type]} · {c.city} · {c.verifiedStudents} verified{' '}
          {c.verifiedStudents === 1 ? 'student' : 'students'}
        </p>
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        <Domains campus={c} onChange={setChange} />
        <Details key={c.version} campus={c} onChange={setChange} />
      </div>
      <PickupPoints campus={c} onChange={setChange} />
      {change ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setChange(null)}
          title={change.title}
          description={change.description}
          confirmLabel={change.confirmLabel}
          destructive={change.destructive}
          testId="campus-change-dialog"
          onConfirm={async (reason) => {
            const updated = await adminApi.updateCampus(id, {
              ...change.body,
              reason,
              expectedVersion: c.version,
            });
            queryClient.setQueryData(queryKeys.campus(id), updated);
            void queryClient.invalidateQueries({ queryKey: ['admin', 'campuses', 'list'] });
            void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
            change.onSaved?.();
          }}
          onStale={() => void campus.refetch()}
        />
      ) : null}
    </div>
  );
}

type PartProps = { campus: AdminCampus; onChange: (c: Change) => void };

function Details({ campus: c, onChange }: PartProps) {
  const [name, setName] = useState(c.name);
  const [shortName, setShortName] = useState(c.shortName);
  const [city, setCity] = useState(c.city);
  const same = name.trim() === c.name && shortName.trim() === c.shortName && city.trim() === c.city;
  return (
    <Card>
      <h2 className="mb-3 font-medium text-text">Details</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onChange({
            title: `Edit ${c.shortName}`,
            description: 'Badges, search and the campus list show the new details.',
            confirmLabel: 'Save',
            body: { name: name.trim(), shortName: shortName.trim(), city: city.trim() },
          });
        }}>
        <Field id="edit-name" label="Full name">
          <Input
            id="edit-name"
            required
            disabled={!c.can.edit}
            value={name}
            onChange={(e) => setName(e.target.value)}
            data-testid="campus-edit-name"
          />
        </Field>
        <Field id="edit-short" label="Short name (on the badge)">
          <Input
            id="edit-short"
            required
            maxLength={16}
            disabled={!c.can.edit}
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
          />
        </Field>
        <Field id="edit-city" label="City or area">
          <Input
            id="edit-city"
            required
            disabled={!c.can.edit}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </Field>
        {c.can.edit ? (
          <Button
            type="submit"
            variant="secondary"
            className="self-end"
            disabled={same}
            data-testid="campus-edit-save">
            Save details
          </Button>
        ) : null}
      </form>
    </Card>
  );
}

function Domains({ campus: c, onChange }: PartProps) {
  const [domain, setDomain] = useState('');
  const domains = c.emailDomains ?? [];
  return (
    <Card>
      <h2 className="mb-1 font-medium text-text">Student email domains</h2>
      <p className="mb-3 text-sm text-text-muted">
        A code sent to one of these proves someone studies here. Staff and student domains often
        differ.
      </p>
      {domains.length ? (
        <ul className="divide-y divide-border" data-testid="campus-domains">
          {domains.map((d) => (
            <li key={d.domain} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2 text-sm text-text">
                {d.domain}
                <Badge variant={d.confirmed ? 'success' : 'warning'}>
                  {d.confirmed ? 'Confirmed' : 'Not confirmed'}
                </Badge>
              </span>
              {c.can.edit ? (
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onChange({
                        title: d.confirmed
                          ? `Mark ${d.domain} as not confirmed`
                          : `Confirm ${d.domain}`,
                        description: d.confirmed
                          ? 'Use this when you are no longer sure who gets these addresses.'
                          : 'Say how you checked that only students get addresses on it.',
                        confirmLabel: d.confirmed ? 'Mark not confirmed' : 'Confirm',
                        body: {
                          emailDomains: domains.map((x) =>
                            x.domain === d.domain ? { ...x, confirmed: !d.confirmed } : x,
                          ),
                        },
                      })
                    }
                    data-testid={`domain-${d.domain}-toggle`}>
                    {d.confirmed ? 'Mark not confirmed' : 'Confirm'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      onChange({
                        title: `Remove ${d.domain}`,
                        description:
                          'New students can’t verify with it. Students already verified keep their badge until it runs out.',
                        confirmLabel: 'Remove',
                        destructive: true,
                        body: { emailDomains: domains.filter((x) => x.domain !== d.domain) },
                      })
                    }
                    data-testid={`domain-${d.domain}-remove`}>
                    Remove
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">None yet: students here verify with their ID.</p>
      )}
      {c.can.edit ? (
        <form
          className="mt-3 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = domain.trim().toLowerCase();
            onChange({
              title: `Add ${clean}`,
              description: 'It starts as not confirmed.',
              confirmLabel: 'Add domain',
              body: { emailDomains: [...domains, { domain: clean, confirmed: false }] },
              onSaved: () => setDomain(''),
            });
          }}>
          <Field id="domain-add" label="Add a domain">
            <Input
              id="domain-add"
              required
              placeholder="live.school.edu.ng"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              data-testid="domain-add"
            />
          </Field>
          <Button type="submit" variant="secondary" data-testid="domain-add-submit">
            Add
          </Button>
        </form>
      ) : null}
    </Card>
  );
}

function PickupPoints({ campus: c, onChange }: PartProps) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PickupPointKind>('gate');
  const [hours, setHours] = useState('');
  const decide = (p: Point, status: 'approved' | 'rejected') =>
    onChange({
      title: status === 'approved' ? `Offer “${p.name}”` : `Don’t offer “${p.name}”`,
      description:
        status === 'approved'
          ? 'Buyers can choose it at checkout. Check it is a public place, never a hostel.'
          : 'Buyers can’t choose it. Orders already going there don’t change.',
      confirmLabel: status === 'approved' ? 'Offer to buyers' : 'Don’t offer',
      destructive: status === 'rejected',
      body: { pickupPoints: [{ id: p.id, status }] },
    });
  return (
    <Card>
      <h2 className="mb-1 font-medium text-text">Pickup points</h2>
      <p className="mb-3 text-sm text-text-muted">
        Public places only: gates, faculties, libraries, student centres. Never a hostel or a room.
      </p>
      <ul className="divide-y divide-border" data-testid="campus-points">
        {c.pickupPoints.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-4 py-2"
            data-testid={`point-${p.id}`}>
            <span className="flex flex-col">
              <span className="flex items-center gap-2 text-sm text-text">
                {p.name}
                <Badge variant={POINT_STATUS[p.status].variant}>
                  {POINT_STATUS[p.status].label}
                </Badge>
              </span>
              <span className="text-xs text-text-muted">
                {[KIND[p.kind], p.hours, p.suggestedBy ? `suggested by /${p.suggestedBy}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            {c.can.edit ? (
              <span className="flex gap-2">
                {p.status !== 'approved' ? (
                  <Button
                    size="sm"
                    onClick={() => decide(p, 'approved')}
                    data-testid={`point-${p.id}-approve`}>
                    Offer to buyers
                  </Button>
                ) : null}
                {p.status !== 'rejected' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => decide(p, 'rejected')}
                    data-testid={`point-${p.id}-reject`}>
                    Don’t offer
                  </Button>
                ) : null}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {c.can.edit ? (
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onChange({
              title: `Add “${name.trim()}”`,
              description: 'Sellers and buyers at this campus can use it straight away.',
              confirmLabel: 'Add pickup point',
              body: {
                pickupPoints: [
                  { name: name.trim(), kind, hours: hours.trim() || null, status: 'approved' },
                ],
              },
              onSaved: () => {
                setName('');
                setHours('');
              },
            });
          }}>
          <Field id="point-name" label="Place">
            <Input
              id="point-name"
              required
              minLength={3}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="point-add-name"
            />
          </Field>
          <Field id="point-kind" label="Kind">
            <Select
              id="point-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as PickupPointKind)}>
              {(Object.keys(KIND) as PickupPointKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="point-hours" label="Hours (optional)">
            <Input
              id="point-hours"
              maxLength={80}
              placeholder="Daytime, 8am–6pm"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="secondary" data-testid="point-add-submit">
            Add
          </Button>
        </form>
      ) : null}
    </Card>
  );
}
