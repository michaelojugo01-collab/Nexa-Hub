import { zodResolver } from '@hookform/resolvers/zod';
import type { AdminChallenge, EarnerLevelKey } from '@nexa/api-contract';
import { EARNER_LEVELS } from '@nexa/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';

import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi, publicApi } from '@/lib/api';
import { lagosInstant, lagosLocal, REWARD_LABEL } from '@/lib/challenge-labels';
import { errorMessage } from '@/lib/errors';
import { koboToNairaText, nairaTextToKobo } from '@/lib/naira';
import { queryKeys } from '@/lib/query-keys';

const whole = (v: string) => /^[1-9]\d{0,8}$/.test(v.replace(/,/g, ''));

const schema = z
  .object({
    name: z.string().trim().min(3, 'Write a name (3–60 characters).').max(60),
    description: z.string().trim().min(10, 'Write what sellers need to do (10–500).').max(500),
    metric: z.enum(['sales_count', 'sales_volume']),
    target: z.string(),
    startsAt: z.string().min(1, 'Choose when it starts.'),
    endsAt: z.string().min(1, 'Choose when it ends.'),
    levels: z.array(z.string()),
    categorySlugs: z.array(z.string()),
    rewardType: z.enum(['badge', 'hoodie', 'airdrop', 'featured_slot']),
    rewardTitle: z.string().trim().min(3, 'Write what they win (3–60 characters).').max(60),
    rewardDescription: z.string().trim().max(200),
    winnerLimit: z
      .string()
      .refine((v) => !v || whole(v), 'A whole number, or empty for everyone at the goal.'),
  })
  .superRefine((v, ctx) => {
    const ok = v.metric === 'sales_count' ? whole(v.target) : !!nairaTextToKobo(v.target);
    if (!ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['target'],
        message:
          v.metric === 'sales_count'
            ? 'Enter a whole number of sales.'
            : 'Enter an amount in naira, e.g. 200000.',
      });
    }
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end is after the start.' });
    }
  });
type Values = z.infer<typeof schema>;

const EMPTY: Values = {
  name: '',
  description: '',
  metric: 'sales_count',
  target: '',
  startsAt: '',
  endsAt: '',
  levels: [],
  categorySlugs: [],
  rewardType: 'badge',
  rewardTitle: '',
  rewardDescription: '',
  winnerLimit: '',
};

const fromChallenge = (c: AdminChallenge): Values => ({
  name: c.name,
  description: c.description,
  metric: c.metric,
  target: c.metric === 'sales_count' ? String(c.target) : koboToNairaText(c.target),
  startsAt: lagosLocal(c.startsAt),
  endsAt: lagosLocal(c.endsAt),
  levels: c.eligibility.levels,
  categorySlugs: c.eligibility.categorySlugs,
  rewardType: c.rewardType,
  rewardTitle: c.rewardTitle,
  rewardDescription: c.rewardDescription,
  winnerLimit: c.winnerLimit ? String(c.winnerLimit) : '',
});

/** /challenges/new and /challenges/:id/edit: always a draft. Publishing is on its page. */
export function ChallengeFormPage() {
  const { id } = useParams();
  const one = useQuery({
    queryKey: queryKeys.challenge(id ?? 'new'),
    queryFn: () => adminApi.getChallenge(id!),
    enabled: !!id,
  });
  if (id && one.isLoading) return <LoadingRows testId="challenge-form-loading" />;
  if (id && !one.data) {
    return (
      <ErrorState
        error={one.error}
        onRetry={() => void one.refetch()}
        testId="challenge-form-error"
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Link
        to={id ? `/challenges/${encodeURIComponent(id)}` : '/challenges'}
        className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {one.data?.name ?? 'Challenges'}
      </Link>
      <PageHeader
        title={id ? 'Edit challenge' : 'New challenge'}
        description="It’s saved as a draft. Nobody sees it until you publish it."
      />
      <ChallengeForm challenge={one.data} />
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-sm text-error" data-testid={`${id}-error`}>
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function ChallengeForm({ challenge }: { challenge?: AdminChallenge }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<unknown>(null);
  const categories = useQuery({
    queryKey: queryKeys.storeCategories,
    queryFn: async () => (await publicApi.listCategories()).data,
    staleTime: 60 * 60_000,
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: challenge ? fromChallenge(challenge) : EMPTY,
  });
  const metric = useWatch({ control: form.control, name: 'metric' });
  const e = form.formState.errors;
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    const body = {
      name: v.name,
      description: v.description,
      metric: v.metric,
      target:
        v.metric === 'sales_count'
          ? Number(v.target.replace(/,/g, ''))
          : nairaTextToKobo(v.target)!,
      startsAt: lagosInstant(v.startsAt),
      endsAt: lagosInstant(v.endsAt),
      eligibility: {
        levels: v.levels as EarnerLevelKey[],
        categorySlugs: v.categorySlugs,
        campusSlugs: [],
      },
      rewardType: v.rewardType,
      rewardTitle: v.rewardTitle,
      rewardDescription: v.rewardDescription,
      winnerLimit: v.winnerLimit ? Number(v.winnerLimit.replace(/,/g, '')) : null,
    };
    try {
      const saved = challenge
        ? await adminApi.updateChallenge(challenge.id, {
            ...body,
            expectedVersion: challenge.version,
          })
        : await adminApi.createChallenge(body);
      queryClient.setQueryData(queryKeys.challenge(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'challenges', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      void navigate(`/challenges/${encodeURIComponent(saved.id)}`);
    } catch (err) {
      setServerError(err);
    }
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate data-testid="challenge-form">
      <Card className="flex flex-col gap-4">
        <h2 className="font-medium text-text">The challenge</h2>
        <Field id="challenge-name" label="Name" error={e.name?.message}>
          <Input id="challenge-name" data-testid="challenge-name" {...form.register('name')} />
        </Field>
        <Field id="challenge-description" label="Description" error={e.description?.message}>
          <Textarea
            id="challenge-description"
            data-testid="challenge-description"
            {...form.register('description')}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field id="challenge-metric" label="What counts">
            <Select
              id="challenge-metric"
              data-testid="challenge-metric"
              {...form.register('metric')}>
              <option value="sales_count">Number of completed sales</option>
              <option value="sales_volume">Value of completed sales</option>
            </Select>
          </Field>
          <Field
            id="challenge-target"
            label={metric === 'sales_count' ? 'Target (sales)' : 'Target (₦)'}
            error={e.target?.message}>
            <Input
              id="challenge-target"
              inputMode="decimal"
              data-testid="challenge-target"
              {...form.register('target')}
            />
          </Field>
          <Field
            id="challenge-start"
            label="Starts (Lagos time)"
            hint="Sales count from here, even for sellers who join later."
            error={e.startsAt?.message}>
            <Input
              id="challenge-start"
              type="datetime-local"
              data-testid="challenge-start"
              {...form.register('startsAt')}
            />
          </Field>
          <Field id="challenge-end" label="Ends (Lagos time)" error={e.endsAt?.message}>
            <Input
              id="challenge-end"
              type="datetime-local"
              data-testid="challenge-end"
              {...form.register('endsAt')}
            />
          </Field>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="font-medium text-text">Who can join</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm text-text-muted">Earner levels (none = any level)</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {EARNER_LEVELS.map((l) => (
              <label key={l.key} className="flex items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  value={l.key}
                  data-testid={`challenge-level-${l.key}`}
                  {...form.register('levels')}
                />
                {l.name}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm text-text-muted">
            Store categories (none = any category)
          </legend>
          {categories.data ? (
            <div className="grid grid-cols-3 gap-2">
              {categories.data.map((c) => (
                <label key={c.slug} className="flex items-center gap-2 text-sm text-text">
                  <input
                    type="checkbox"
                    value={c.slug}
                    data-testid={`challenge-category-${c.slug}`}
                    {...form.register('categorySlugs')}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          ) : categories.error ? (
            <p className="text-sm text-text-muted">
              Categories didn’t load.{' '}
              <button
                type="button"
                className="text-accent"
                onClick={() => void categories.refetch()}>
                Try again
              </button>
            </p>
          ) : (
            <p className="text-sm text-text-muted">Loading categories…</p>
          )}
        </fieldset>
        <p className="text-xs text-text-muted">
          Campuses can be chosen once the student marketplace exists.
        </p>
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="font-medium text-text">The reward</h2>
        <div className="grid grid-cols-2 gap-4">
          <Field
            id="challenge-reward-type"
            label="Type"
            hint="Airdrops are proposed and approved separately, after it ends. A featured slot is placed by hand in Featured.">
            <Select
              id="challenge-reward-type"
              data-testid="challenge-reward-type"
              {...form.register('rewardType')}>
              {Object.entries(REWARD_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="challenge-winner-limit"
            label="Winner limit (optional)"
            hint="Empty: everyone who reaches the goal wins. A number: the first to get there."
            error={e.winnerLimit?.message}>
            <Input
              id="challenge-winner-limit"
              inputMode="numeric"
              data-testid="challenge-winner-limit"
              {...form.register('winnerLimit')}
            />
          </Field>
          <Field
            id="challenge-reward-title"
            label="What sellers read"
            error={e.rewardTitle?.message}>
            <Input
              id="challenge-reward-title"
              placeholder="e.g. Earner hoodie"
              data-testid="challenge-reward-title"
              {...form.register('rewardTitle')}
            />
          </Field>
          <Field
            id="challenge-reward-description"
            label="More about it (optional)"
            error={e.rewardDescription?.message}>
            <Input
              id="challenge-reward-description"
              data-testid="challenge-reward-description"
              {...form.register('rewardDescription')}
            />
          </Field>
        </div>
      </Card>

      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="challenge-form-server-error">
          {errorMessage(serverError)}
        </div>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={form.formState.isSubmitting} data-testid="challenge-save">
          {form.formState.isSubmitting ? 'Saving…' : 'Save draft'}
        </Button>
      </div>
    </form>
  );
}
