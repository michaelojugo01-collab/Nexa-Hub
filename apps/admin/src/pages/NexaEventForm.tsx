import { zodResolver } from '@hookform/resolvers/zod';
import { ADMIN_REASON_MAX, ADMIN_REASON_MIN, type EventRefundPolicyKey } from '@nexa/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi, publicApi } from '@/lib/api';
import { lagosInstant } from '@/lib/challenge-labels';
import { errorMessage } from '@/lib/errors';
import { refreshEvents } from '@/lib/event-labels';
import { nairaTextToKobo } from '@/lib/naira';
import { queryKeys } from '@/lib/query-keys';

import { wholeNumber } from './CampaignDialogs';

const needed = (message: string) => z.string().trim().min(1, message);
const count = z.string().refine((v) => (wholeNumber(v) ?? 0) > 0, 'Enter a whole number.');
const schema = z
  .object({
    title: needed('Give it a title.'),
    categorySlug: needed('Choose a category.'),
    description: needed('Say what it is.'),
    kind: z.enum(['in_person', 'online']),
    startsAt: needed('Choose when it starts.'),
    endsAt: needed('Choose when it ends.'),
    doorsAt: z.string(),
    venueName: z.string().trim(),
    address: z.string().trim(),
    city: z.string().trim(),
    stateSlug: z.string(),
    platform: z.string().trim(),
    joinUrl: z.string().trim(),
    coverUrl: needed('Add a cover picture.'),
    capacity: count,
    refundPolicy: needed('Choose when people can get a refund.'),
    minimumAge: z.string().refine((v) => !v || wholeNumber(v) !== null, 'Enter a whole number.'),
    tickets: z
      .array(
        z.object({
          name: needed('Name this ticket.'),
          price: z
            .string()
            .refine((v) => !v.trim() || nairaTextToKobo(v) !== null, 'Enter naira, or leave it.'),
          quantity: count,
        }),
      )
      .min(1),
    reason: z
      .string()
      .trim()
      .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
      .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
  })
  .superRefine((v, ctx) => {
    const where: (keyof typeof v)[] =
      v.kind === 'online' ? ['platform', 'joinUrl'] : ['venueName', 'address', 'city', 'stateSlug'];
    for (const path of where)
      if (!v[path]) ctx.addIssue({ code: 'custom', path: [path], message: 'Fill this in.' });
  });
type Values = z.infer<typeof schema>;
type Field = Exclude<keyof Values, 'tickets'>;
const TICKET = { name: '', price: '', quantity: '' };

/** One of Nexa's own events. Every limit (dates, prices, places) is the server's. */
export function NexaEventForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<unknown>(null);
  const options = useQuery({
    queryKey: queryKeys.eventOptions,
    queryFn: () => publicApi.getEventOptions(),
    staleTime: 60 * 60_000,
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      categorySlug: '',
      description: '',
      kind: 'in_person',
      startsAt: '',
      endsAt: '',
      doorsAt: '',
      venueName: '',
      address: '',
      city: '',
      stateSlug: '',
      platform: '',
      joinUrl: '',
      coverUrl: '',
      capacity: '',
      refundPolicy: '',
      minimumAge: '',
      tickets: [TICKET],
      reason: '',
    },
  });
  const tickets = useFieldArray({ control: form.control, name: 'tickets' });
  const online = useWatch({ control: form.control, name: 'kind' }) === 'online';
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      const isOnline = v.kind === 'online';
      const e = await adminApi.createEvent({
        title: v.title,
        categorySlug: v.categorySlug,
        description: v.description,
        kind: v.kind,
        startsAt: lagosInstant(v.startsAt),
        endsAt: lagosInstant(v.endsAt),
        doorsAt: lagosInstant(v.doorsAt) || null,
        venue: isOnline
          ? null
          : {
              name: v.venueName,
              address: v.address,
              landmark: null,
              city: v.city,
              stateSlug: v.stateSlug,
            },
        onlinePlatform: isOnline ? v.platform : null,
        joinUrl: isOnline ? v.joinUrl : null,
        capacity: wholeNumber(v.capacity)!,
        coverUrl: v.coverUrl,
        refundPolicy: v.refundPolicy as EventRefundPolicyKey,
        minimumAge: wholeNumber(v.minimumAge),
        ticketTypes: v.tickets.map((t) => ({
          name: t.name,
          price: t.price.trim()
            ? { amountKobo: nairaTextToKobo(t.price)!, currency: 'NGN' as const }
            : null,
          quantity: wholeNumber(t.quantity)!,
        })),
        reason: v.reason,
      });
      queryClient.setQueryData(queryKeys.event(e.id), e);
      refreshEvents(queryClient);
      onClose();
      void navigate(`/events/${encodeURIComponent(e.id)}`);
    } catch (err) {
      setServerError(err);
    }
  });
  const shown = (id: string, label: string, error: string | undefined, input: ReactNode) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {input}
      {error ? (
        <p className="text-sm text-error" data-testid={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
  const field = (name: Field, label: string, input: (id: string) => ReactNode) => {
    const id = `nexa-event-${name}`;
    return shown(id, label, form.formState.errors[name]?.message, input(id));
  };
  const text = (name: Field, label: string, type?: string) =>
    field(name, label, (id) => (
      <Input
        id={id}
        type={type === 'number' ? undefined : type}
        inputMode={type === 'number' ? 'numeric' : undefined}
        data-testid={id}
        {...form.register(name)}
      />
    ));
  const area = (name: Field, label: string) =>
    field(name, label, (id) => (
      <Textarea id={id} rows={2} data-testid={id} {...form.register(name)} />
    ));
  const choose = (name: Field, label: string, list: { key: string; label: string }[] = []) =>
    field(name, label, (id) => (
      <Select id={id} data-testid={id} {...form.register(name)}>
        <option value="">Choose…</option>
        {list.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </Select>
    ));
  return (
    <form
      onSubmit={submit}
      className="flex max-h-dialog-form flex-col gap-3 overflow-y-auto px-1"
      noValidate>
      {text('title', 'Title')}
      <div className="grid grid-cols-2 gap-3">
        {choose('categorySlug', 'Category', options.data?.categories)}
        {field('kind', 'Where', (id) => (
          <Select id={id} data-testid={id} {...form.register('kind')}>
            <option value="in_person">In person</option>
            <option value="online">Online</option>
          </Select>
        ))}
      </div>
      {options.error ? (
        <p role="alert" className="text-sm text-error">
          {errorMessage(options.error)}{' '}
          <button type="button" className="underline" onClick={() => void options.refetch()}>
            Try again
          </button>
        </p>
      ) : null}
      {area('description', 'What it is')}
      <div className="grid grid-cols-2 gap-3">
        {text('startsAt', 'Starts (Lagos time)', 'datetime-local')}
        {text('endsAt', 'Ends (Lagos time)', 'datetime-local')}
        {online ? null : text('doorsAt', 'Doors open (optional)', 'datetime-local')}
        {online ? text('platform', 'Platform, e.g. Zoom') : text('venueName', 'Venue')}
        {online ? text('joinUrl', 'Join link (ticket holders only)') : text('address', 'Address')}
        {online ? null : text('city', 'City or area')}
        {online ? null : choose('stateSlug', 'State', options.data?.states)}
      </div>
      {text('coverUrl', 'Cover picture (https:// address)')}
      <div className="grid grid-cols-2 gap-3">
        {choose('refundPolicy', 'Refunds', options.data?.refundPolicies)}
        {text('capacity', 'Places in total', 'number')}
        {text('minimumAge', 'Youngest age (optional)', 'number')}
      </div>
      <fieldset className="flex flex-col gap-3 border-t border-border pt-3">
        <legend className="text-sm font-medium text-text">Tickets</legend>
        {tickets.fields.map((t, i) => {
          const errors = form.formState.errors.tickets?.[i];
          const cell = (name: 'name' | 'price' | 'quantity', label: string) => {
            const id = `nexa-event-ticket-${i}-${name}`;
            return shown(
              id,
              label,
              errors?.[name]?.message,
              <Input
                id={id}
                inputMode={name === 'name' ? undefined : 'decimal'}
                data-testid={id}
                {...form.register(`tickets.${i}.${name}`)}
              />,
            );
          };
          return (
            <div key={t.id} className="flex items-start gap-3">
              <div className="grid flex-1 grid-cols-3 gap-3">
                {cell('name', 'Name')}
                {cell('price', 'Price (₦, empty = free)')}
                {cell('quantity', 'How many')}
              </div>
              {tickets.fields.length > 1 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-7"
                  aria-label={`Remove ticket ${i + 1}`}
                  onClick={() => tickets.remove(i)}>
                  <Trash2 aria-hidden className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          );
        })}
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={tickets.fields.length >= (options.data?.limits.ticketTypes ?? 1)}
          onClick={() => tickets.append(TICKET)}
          data-testid="nexa-event-add-ticket">
          <Plus aria-hidden className="h-4 w-4" /> Add a ticket
        </Button>
      </fieldset>
      {area('reason', 'Reason (goes in the audit log)')}
      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="nexa-event-error">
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
          data-testid="nexa-event-submit">
          {form.formState.isSubmitting ? 'Saving…' : 'Send for approval'}
        </Button>
      </div>
    </form>
  );
}
