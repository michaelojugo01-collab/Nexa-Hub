import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ProductPage from '../[store]/[product]/page';
import StorePage from '../[store]/page';

// R11 on the public web: the server's summary and reviews; structured data only when real.
vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }));

const p = <T>(value: T) => ({ params: Promise.resolve(value) });
const ADIRE = { store: 'adaezeprints', product: 'adire-textile-mockups' }; // 13 public reviews
const ASO_EBI = { store: 'adaezeprints', product: 'aso-ebi-colour-palette-guide' }; // 2: too few

const html = async (page: Promise<ReactElement>) => renderToStaticMarkup(await page);
const jsonLd = (markup: string) =>
  JSON.parse(
    /<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s
      .exec(markup)![1]!
      .replace(/\\u003c/g, '<'),
  );

afterEach(() => vi.unstubAllEnvs());

describe('reviews on the web (R11)', () => {
  it('flags off: no trace, the old Verified mark', async () => {
    vi.stubEnv('MOCK_FLAGS', '');
    const product = await html(ProductPage(p(ADIRE)));
    expect(product).not.toContain('data-testid="reviews"');
    expect(jsonLd(product).aggregateRating).toBeUndefined();
    const store = await html(StorePage(p({ store: 'adaezeprints' })));
    expect(store).toContain('>Verified<');
    expect(store).not.toContain('card-rating');
  });

  it('shows the server’s headline and matches it in JSON-LD', async () => {
    vi.stubEnv('MOCK_FLAGS', 'reviews');
    const markup = await html(ProductPage(p(ADIRE)));
    const ld = jsonLd(markup);
    expect(ld.aggregateRating.reviewCount).toBe(13);
    expect(markup).toContain(`${ld.aggregateRating.ratingValue.toFixed(1)} out of 5 · 13 reviews`);
    expect(ld.review).toHaveLength(5);
    expect(ld.review[0].author.name).toMatch(/^\S+( [A-Z]\.)?$/);
  });

  it('too few reviews: no average anywhere, no structured rating', async () => {
    vi.stubEnv('MOCK_FLAGS', 'reviews');
    const markup = await html(ProductPage(p(ASO_EBI)));
    expect(markup).toContain('Not enough reviews yet');
    expect(jsonLd(markup).aggregateRating).toBeUndefined();
    expect(jsonLd(markup).review).toBeUndefined();
  });

  it('a store shows its badges and reviews across products', async () => {
    vi.stubEnv('MOCK_FLAGS', 'reviews,sellerBadges');
    const markup = await html(StorePage(p({ store: 'kolacreates' })));
    expect(markup).toContain('store-badge-verified');
    expect(markup).toContain('store-badge-sold_100');
    expect(await html(StorePage(p({ store: 'adaezeprints' })))).toContain('card-rating');
  });
});
