import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CollectionPage, { generateMetadata } from '../c/[slug]/page';

// R10 on the public web: featured collection pages show only what the server returns.
vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }));

const p = <T>(value: T) => ({ params: Promise.resolve(value) });

async function digestOf(promise: Promise<unknown>) {
  try {
    await promise;
    return null;
  } catch (error) {
    return (error as { digest?: string }).digest ?? String(error);
  }
}

async function html(page: Promise<ReactElement>) {
  return renderToStaticMarkup(await page);
}

function jsonLd(markup: string) {
  const match = /<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s.exec(markup);
  return JSON.parse(match![1]!.replace(/\\u003c/g, '<'));
}

afterEach(() => vi.unstubAllEnvs());

describe('collection page (R10)', () => {
  it('is a 404 while featured collections are off', async () => {
    vi.stubEnv('MOCK_FLAGS', '');
    expect(await digestOf(CollectionPage(p({ slug: 'back-to-school' })))).toBe(
      'NEXT_HTTP_ERROR_FALLBACK;404',
    );
  });

  it('shows the server’s title, note, dates and items, with Open Graph and JSON-LD', async () => {
    vi.stubEnv('MOCK_FLAGS', 'featuredCollections');
    const markup = await html(CollectionPage(p({ slug: 'back-to-school' })));
    expect(markup).toContain('data-testid="collection-note"');
    expect(markup).toMatch(/items · Until /);
    const ld = jsonLd(markup);
    expect(ld['@type']).toBe('CollectionPage');
    expect(ld.url).toMatch(/\/c\/back-to-school$/);
    expect(ld.mainEntity.itemListElement.length).toBeGreaterThan(0);
    const meta = await generateMetadata(p({ slug: 'back-to-school' }));
    expect(meta.openGraph).toMatchObject({ url: expect.stringMatching(/\/c\/back-to-school$/) });
    expect(String(meta.title)).toMatch(/picked by/);
  });

  it('ended, scheduled and unknown collections are 404s (not indexed)', async () => {
    vi.stubEnv('MOCK_FLAGS', 'featuredCollections');
    for (const slug of ['sallah-specials', 'harmattan-glow', 'no-such-collection', 'X']) {
      expect(await digestOf(CollectionPage(p({ slug })))).toBe('NEXT_HTTP_ERROR_FALLBACK;404');
    }
  });
});
