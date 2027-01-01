import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import EventPage, { generateMetadata } from '../events/[slug]/page';
import robots from '../robots';
import sitemap from '../sitemap';
import TicketTransferPage, {
  generateMetadata as transferMetadata,
} from '../ticket-transfers/[id]/page';

// R15 on the public web: event pages show only what the server returns, and never a join link.
vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }));

const p = <T>(value: T) => ({ params: Promise.resolve(value) });
const html = async (page: Promise<ReactElement>) => renderToStaticMarkup(await page);
const jsonLd = (markup: string) =>
  JSON.parse(
    /<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s
      .exec(markup)![1]!
      .replace(/\\u003c/g, '<'),
  );
const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { digest?: string }) => error.digest ?? String(error),
  );
const eventUrls = async () =>
  (await sitemap()).map((e) => e.url).filter((u) => u.includes('/events/'));

describe('event pages (R15)', () => {
  beforeEach(() => vi.stubEnv('MOCK_FLAGS', 'events'));
  afterEach(() => vi.unstubAllEnvs());

  it('lists open events in the sitemap, and none while events are off', async () => {
    expect((await eventUrls()).length).toBeGreaterThan(3);
    vi.stubEnv('MOCK_FLAGS', '');
    expect(await eventUrls()).toEqual([]);
    expect(await digestOf(EventPage(p({ slug: 'evt_fx_design_night' })))).toMatch(/404/);
  });

  it('every event: Open Graph, JSON-LD with offers and the right kind of place', async () => {
    const kinds = new Set<string>();
    for (const url of await eventUrls()) {
      const slug = url.split('/').pop()!;
      const ld = jsonLd(await html(EventPage(p({ slug }))));
      expect(ld).toMatchObject({ '@type': 'Event', url });
      expect(ld.offers.length).toBeGreaterThan(0);
      for (const o of ld.offers) {
        expect(o).toMatchObject({
          priceCurrency: 'NGN',
          price: expect.stringMatching(/^\d+\.\d\d$/),
        });
        expect(o.availability).toMatch(/^https:\/\/schema\.org\/\w+$/);
      }
      const mode = ld.eventAttendanceMode.split('/').pop();
      kinds.add(mode);
      expect(ld.location['@type']).toBe(
        mode === 'OnlineEventAttendanceMode' ? 'VirtualLocation' : 'Place',
      );
      // The only address for an online event is this page.
      if (mode === 'OnlineEventAttendanceMode') expect(ld.location.url).toBe(url);
      const meta = await generateMetadata(p({ slug }));
      expect(meta.openGraph).toMatchObject({ url });
    }
    expect(kinds.size).toBe(2);
  });

  it('the join link is nowhere on any page, tag or structured data', async () => {
    for (const url of await eventUrls()) {
      const params = { slug: url.split('/').pop()! };
      const all =
        (await html(EventPage(p(params)))) + JSON.stringify(await generateMetadata(p(params)));
      expect(all).not.toMatch(/joinUrl|meet\.example\.com|zoom\.us\/|meet\.google\.com\//i);
    }
  });

  it('an ID leads to the page’s own address; a draft or unknown event is a 404', async () => {
    expect(await digestOf(EventPage(p({ slug: 'evt_fx_design_night' })))).toMatch(
      /NEXT_REDIRECT.*\/events\//,
    );
    for (const slug of ['no-such-event', 'x', 'a b'])
      expect(await digestOf(EventPage(p({ slug })))).toMatch(/404/);
  });

  it('a postponed event says so; one that is over isn’t indexed', async () => {
    const at = async (id: string) =>
      /\/events\/([\w-]+)/.exec((await digestOf(EventPage(p({ slug: id })))) ?? '')![1]!;
    const postponed = await html(EventPage(p({ slug: await at('evt_fx_postponed') })));
    expect(jsonLd(postponed).eventStatus).toMatch(/EventPostponed$/);
    expect(postponed).toContain('data-testid="event-notice"');
    expect(await generateMetadata(p({ slug: await at('evt_fx_settled') }))).toMatchObject({
      robots: { index: false },
    });
  });

  it('a sent ticket’s page names nobody and is never indexed', async () => {
    const markup = await html(TicketTransferPage(p({ id: 'ttr_fx_1' })));
    expect(markup).toContain('Someone sent you a ticket');
    expect(await transferMetadata(p({ id: 'ttr_fx_1' }))).toMatchObject({
      robots: { index: false, follow: false },
    });
    expect(robots()).toMatchObject({
      rules: [{ disallow: expect.arrayContaining(['/ticket-transfers/']) }],
    });
  });
});
