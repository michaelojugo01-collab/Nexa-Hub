import { zodResolver } from '@hookform/resolvers/zod';
import { ADMIN_REASON_MAX, ADMIN_REASON_MIN, type CampaignType } from '@nexa/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi, publicApi } from '@/lib/api';
import { PLATFORM_LABEL, refreshCampaigns } from '@/lib/campaign-labels';
import { errorMessage } from '@/lib/errors';
import { nairaTextToKobo } from '@/lib/naira';
import { queryKeys } from '@/lib/query-keys';

import { wholeNumber } from './CampaignDialogs';

const amount = z
  .string()
  .refine((v) => (nairaTextToKobo(v) ?? 0) > 0, 'Enter an amount in naira, e.g. 15000.');
const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const schema = z
  .object({
    type: z.enum(['clipping', 'ugc_views', 'ugc_fixed']),
    title: z.string().trim().min(1, 'Give it a title.').max(80),
    description: z.string().trim().min(1, 'Say what it’s about.'),
    categorySlug: z.string().min(1, 'Choose a category.'),
    dos: z.string().refine((v) => lines(v).length > 0, 'Add at least one thing to do.'),
    hashtag: z.string().trim(),
    assetUrl: z.string().trim(),
    platforms: z
      .array(z.enum(['tiktok', 'instagram', 'youtube', 'x']))
      .min(1, 'Choose one or more.'),
    rate: amount,
    perPost: z.string(),
    budget: amount,
    days: z.string().refine((v) => (wholeNumber(v) ?? 0) > 0, 'Enter how many days it runs.'),
    reason: z
      .string()
      .trim()
      .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
      .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
  })
  .refine((v) => v.type === 'ugc_fixed' || amount.safeParse(v.perPost).success, {
    path: ['perPost'],
    message: 'Enter the most one post can earn.',
  });
type Values = z.infer<typeof schema>;

/** One of Nexa's own campaigns. The limits, blocked topics and the month's cap are the server's. */
export function NexaCampaignForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // One key per opening: a double submit or a retry can't propose twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [serverError, setServerError] = useState<unknown>(null);
  const categories = useQuery({
    queryKey: queryKeys.storeCategories,
    queryFn: async () => (await publicApi.listCategories()).data,
    staleTime: 60 * 60_000,
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: 'ugc_views',
      title: '',
      description: '',
      categorySlug: '',
      dos: '',
      hashtag: '',
      assetUrl: '',
      platforms: [],
      rate: '',
      perPost: '',
      budget: '',
      days: '30',
      reason: '',
    },
  });
  const type: CampaignType = useWatch({ control: form.control, name: 'type' });
  const fixed = type === 'ugc_fixed';
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      const c = await adminApi.proposeCampaign({
        type: v.type,
        title: v.title,
        description: v.description,
        categorySlug: v.categorySlug,
        dos: lines(v.dos),
        hashtag: v.hashtag || null,
        assetUrl: v.assetUrl || null,
        platforms: v.platforms,
        rateKobo: nairaTextToKobo(v.rate)!,
        maxPerSubmissionKobo: v.type === 'ugc_fixed' ? null : nairaTextToKobo(v.perPost),
        budgetKobo: nairaTextToKobo(v.budget)!,
        days: wholeNumber(v.days)!,
        reason: v.reason,
        idempotencyKey,
      });
      queryClient.setQueryData(queryKeys.campaign(c.id), c);
      refreshCampaigns(queryClient);
      onClose();
      void navigate(`/campaigns/${encodeURIComponent(c.id)}`);
    } catch (err) {
      setServerError(err);
    }
  });
  const field = (name: keyof Values, label: string, input: (id: string) => ReactNode) => {
    const id = `nexa-campaign-${name}`;
    const error = form.formState.errors[name]?.message;
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{label}</Label>
        {input(id)}
        {error ? (
          <p className="text-sm text-error" data-testid={`${id}-error`}>
            {error}
          </p>
        ) : null}
      </div>
    );
  };
  const text = (name: keyof Values, label: string, numeric = false) =>
    field(name, label, (id) => (
      <Input
        id={id}
        inputMode={numeric ? 'decimal' : undefined}
        data-testid={id}
        {...form.register(name)}
      />
    ));
  const area = (name: keyof Values, label: string) =>
    field(name, label, (id) => (
      <Textarea id={id} rows={2} data-testid={id} {...form.register(name)} />
    ));
  return (
    <form
      onSubmit={submit}
      className="flex max-h-dialog-form flex-col gap-3 overflow-y-auto px-1"
      noValidate>
      <div className="grid grid-cols-2 gap-3">
        {field('type', 'Kind', (id) => (
          <Select id={id} data-testid={id} {...form.register('type')}>
            <option value="ugc_views">Own videos, paid by views</option>
            <option value="ugc_fixed">Own videos, fixed fee</option>
            <option value="clipping">Clips of a video</option>
          </Select>
        ))}
        {field('categorySlug', 'Category', (id) => (
          <Select id={id} data-testid={id} {...form.register('categorySlug')}>
            <option value="">Choose…</option>
            {categories.data?.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </Select>
        ))}
      </div>
      {text('title', 'Title')}
      {area('description', 'What it’s about')}
      {area('dos', 'What creators should do (one per line)')}
      <div className="grid grid-cols-2 gap-3">
        {text('hashtag', 'Hashtag (optional)')}
        {text('assetUrl', type === 'clipping' ? 'Link to the video' : 'Link to files (optional)')}
      </div>
      {field('platforms', 'Platforms', (id) => (
        <div id={id} className="flex gap-4">
          {Object.entries(PLATFORM_LABEL).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm text-text">
              <input
                type="checkbox"
                value={key}
                data-testid={`${id}-${key}`}
                {...form.register('platforms')}
              />
              {label}
            </label>
          ))}
        </div>
      ))}
      <div className="grid grid-cols-2 gap-3">
        {text('rate', fixed ? 'Fee per approved video (₦)' : 'Rate per 1,000 views (₦)', true)}
        {fixed ? null : text('perPost', 'Most one post can earn (₦)', true)}
        {text('budget', 'Budget (₦)', true)}
        {text('days', 'Runs for (days)', true)}
      </div>
      {area('reason', 'Reason (goes in the audit log)')}
      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="nexa-campaign-error">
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
          data-testid="nexa-campaign-submit">
          {form.formState.isSubmitting ? 'Saving…' : 'Send for approval'}
        </Button>
      </div>
    </form>
  );
}
