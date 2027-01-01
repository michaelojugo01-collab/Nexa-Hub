import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { AppActions } from '@/components/AppActions';
import { Avatar } from '@/components/Avatar';
import { JsonLd } from '@/components/JsonLd';
import { PageShell } from '@/components/PageShell';
import { RefCodeBox } from '@/components/RefCodeBox';
import { getEventPage } from '@/lib/data';
import { eventJsonLd, eventMetadata, eventPath } from '@/lib/seo';

/**
 * R15 event page (read-only). Dates, prices, availability and the words about them are the
 * server's; tickets are bought in the app. An online event's join link isn't in the answer, so
 * it can't be here. 404 while events are off, or for a draft or an unknown event.
 */

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return [];
}

async function load(params: Props['params']) {
  const { slug } = await params;
  if (!/^[\w-]{3,100}$/.test(slug)) notFound();
  const result = await getEventPage(slug);
  if (result.kind === 'redirect') permanentRedirect(result.to);
  if (result.kind !== 'found') notFound();
  return result.data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return eventMetadata(await load(params));
}

function Fact({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <div className="flex flex-col py-3" data-testid={testId}>
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="text-base text-text">{children}</dd>
    </div>
  );
}

export default async function EventPage({ params }: Props) {
  const event = await load(params);
  const path = eventPath(event);
  const { organiser, venue, notice } = event;
  const organiserCard = (
    <>
      <Avatar name={organiser.name} src={organiser.avatarUrl} ring={organiser.verified} />
      <span className="flex flex-1 flex-col">
        <span className="font-display text-subheading uppercase text-text">{organiser.name}</span>
        {organiser.eventsLine ? (
          <span className="text-sm text-text-muted">{organiser.eventsLine}</span>
        ) : null}
      </span>
    </>
  );

  return (
    <PageShell path={path} type="event">
      <JsonLd data={eventJsonLd(event)} />
      {event.coverUrl ? (
        <div className="relative aspect-4/3 w-full overflow-hidden bg-surface-muted sm:rounded-lg">
          <Image
            src={event.coverUrl}
            alt=""
            fill
            priority
            sizes="(max-width: 640px) 100vw, 640px"
            className="object-cover"
          />
        </div>
      ) : null}
      <section className="flex flex-col gap-3 px-5 pt-5">
        <span className="font-display text-overline uppercase text-text-muted">
          {event.category.label}
        </span>
        <h1 className="font-display text-title uppercase text-text">{event.title}</h1>
        {notice ? (
          <div className="rounded-md bg-surface-muted p-3" data-testid="event-notice">
            <span className="block font-display text-label uppercase text-text">
              {notice.title}
            </span>
            <p className="pt-1 text-sm text-text">{notice.message}</p>
          </div>
        ) : null}
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-display text-heading text-text" data-testid="event-price">
            {event.priceLabel}
          </span>
          {event.availabilityLabel ? (
            <span
              className="rounded-full bg-surface-muted px-2 py-0.5 font-display text-overline uppercase text-text"
              data-testid="event-availability">
              {event.availabilityLabel}
            </span>
          ) : null}
        </span>
        <dl className="divide-y divide-border">
          <Fact label="When" testId="event-when">
            {event.whenLabel}
            {event.doorsLabel ? (
              <span className="block text-sm text-text-muted">{event.doorsLabel}</span>
            ) : null}
          </Fact>
          <Fact label="Where" testId="event-where">
            {venue ? (
              <>
                {venue.name}
                <span className="block text-sm text-text-muted">{venue.fullAddress}</span>
                <a
                  href={venue.mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center text-sm underline">
                  Open the map
                </a>
              </>
            ) : (
              <>
                {event.place.label}
                {event.online ? (
                  <span className="block text-sm text-text-muted">{event.online.note}</span>
                ) : null}
              </>
            )}
          </Fact>
          {event.ageNote ? (
            <Fact label="Age" testId="event-age">
              {event.ageNote}
            </Fact>
          ) : null}
          <Fact label="Refunds" testId="event-refunds">
            {event.refundPolicy.label}
            <span className="block text-sm text-text-muted">{event.refundPolicy.description}</span>
          </Fact>
        </dl>
        <RefCodeBox path={path} />
        <AppActions
          path={path}
          primaryLabel={event.canBuy ? 'Get tickets in the app' : 'Open in the app'}
        />
        {event.canBuy ? (
          <p className="text-xs text-text-subtle">
            Payment happens securely in the Nexa Hub app. This page never asks for card details.
          </p>
        ) : null}
      </section>

      <section className="px-5 pt-8" aria-labelledby="about-heading">
        <h2 id="about-heading" className="pb-3 font-display text-heading uppercase text-text">
          About
        </h2>
        <p className="whitespace-pre-line text-base text-text">{event.description}</p>
      </section>

      {event.lineup.length ? (
        <section className="px-5 pt-8" aria-labelledby="lineup-heading">
          <h2 id="lineup-heading" className="pb-3 font-display text-heading uppercase text-text">
            Who’s there
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {event.lineup.map((p) => (
              <li key={p.name} className="py-2 text-base text-text">
                {p.name}
                {p.role ? <span className="text-sm text-text-muted"> · {p.role}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="px-5 pt-8" aria-labelledby="tickets-heading">
        <h2 id="tickets-heading" className="pb-3 font-display text-heading uppercase text-text">
          Tickets
        </h2>
        <ul className="flex flex-col divide-y divide-border" data-testid="event-tickets">
          {event.ticketTypes.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-3 py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-display text-label uppercase text-text">{t.name}</span>
                {[t.description, t.seatsLabel, t.earlyBirdLabel, t.availabilityLabel]
                  .filter(Boolean)
                  .map((line) => (
                    <span key={line} className="text-sm text-text-muted">
                      {line}
                    </span>
                  ))}
              </span>
              <span className="font-display text-label text-text">{t.priceLabel}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="px-5 pt-6" aria-label="Organiser">
        {organiser.storeSlug ? (
          <Link
            href={`/${organiser.storeSlug}`}
            prefetch={false}
            className="flex items-center gap-3 rounded-lg border border-border p-3"
            data-testid="event-organiser">
            {organiserCard}
            <span className="font-display text-label uppercase text-text">Visit store</span>
          </Link>
        ) : (
          <div
            className="flex items-center gap-3 rounded-lg border border-border p-3"
            data-testid="event-organiser">
            {organiserCard}
          </div>
        )}
      </section>
    </PageShell>
  );
}
