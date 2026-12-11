import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ProductPage, { generateMetadata as productMeta } from '../[store]/[product]/page';
import StorePage from '../[store]/page';
import BundlePage, { generateMetadata as bundleMeta } from '../bundle/[store]/[bundle]/page';

// R1 on the public web: the pages only show what the server returns. MOCK_FLAGS turns the
// pretend server's release-module flags on (mock mode only).
vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }));

const p = <T>(value: T) => ({ params: Promise.resolve(value) });
const PWYW = { store: 'adaezeprints', product: 'adire-colouring-pages' }; // from ₦500
const KIT = { store: 'adaezeprints', bundle: 'fashion-business-kit' };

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

describe('all R1 flags off: no trace on the web', () => {
  it('a pay-what-you-want product shows a plain price and a plain offer', async () => {
    vi.stubEnv('MOCK_FLAGS', '');
    const markup = await html(ProductPage(p(PWYW)));
    expect(markup).not.toMatch(/pay what you want/i);
    expect(jsonLd(markup).offers.priceSpecification).toBeUndefined();
    expect((await productMeta(p(PWYW))).title).not.toMatch(/pay what you want/i);
  });

  it('the store page has no bundles and the bundle page is a 404', async () => {
    vi.stubEnv('MOCK_FLAGS', '');
    const markup = await html(StorePage(p({ store: 'adaezeprints' })));
    expect(markup).not.toContain('data-testid="store-bundles"');
    expect(markup).not.toMatch(/pay what you want/i);
    expect(await digestOf(BundlePage(p(KIT)))).toBe('NEXT_HTTP_ERROR_FALLBACK;404');
  });
});

describe('pay what you want on (bundles off)', () => {
  it('shows the server’s label and a minimum-price offer in JSON-LD', async () => {
    vi.stubEnv('MOCK_FLAGS', 'payWhatYouWant');
    const markup = await html(ProductPage(p(PWYW)));
    expect(markup).toContain('Pay what you want · from ₦500');
    expect(jsonLd(markup).offers).toMatchObject({
      '@type': 'Offer',
      price: '500.00',
      priceCurrency: 'NGN',
      priceSpecification: { '@type': 'PriceSpecification', minPrice: '500.00', price: '500.00' },
    });
    expect((await productMeta(p(PWYW))).title).toBe(
      'Adire Colouring Pages – Pay what you want · from ₦500',
    );
    // Only its own feature: no bundles.
    expect(await digestOf(BundlePage(p(KIT)))).toBe('NEXT_HTTP_ERROR_FALLBACK;404');
  });

  it('the store card shows the label', async () => {
    vi.stubEnv('MOCK_FLAGS', 'payWhatYouWant');
    const markup = await html(StorePage(p({ store: 'adaezeprints' })));
    expect(markup).toContain('Pay what you want · from ₦500');
    expect(markup).not.toContain('data-testid="store-bundles"');
  });
});

describe('bundles on (pay what you want off)', () => {
  it('renders the bundle page with the server’s worth and savings', async () => {
    vi.stubEnv('MOCK_FLAGS', 'bundles');
    const markup = await html(BundlePage(p(KIT)));
    expect(markup).toContain('Fashion business kit');
    expect(markup).toContain('₦12,000');
    expect(markup).toMatch(/Worth ₦18,500/);
    expect(markup).toMatch(/Save 35%/);
    expect(markup).toContain('Buy in the app');
    const ld = jsonLd(markup);
    expect(ld['@type']).toBe('ProductCollection');
    expect(ld.offers).toMatchObject({ price: '12000.00', priceCurrency: 'NGN' });
    expect(ld.includesObject).toHaveLength(3);
    const meta = await bundleMeta(p(KIT));
    expect(meta.alternates?.canonical).toBe(
      'https://nexahub.app/bundle/adaezeprints/fashion-business-kit',
    );
    // Only its own feature: the PWYW product stays a plain price.
    expect(await html(ProductPage(p(PWYW)))).not.toMatch(/pay what you want/i);
  });

  it('lists live bundles on the store page, never drafts', async () => {
    vi.stubEnv('MOCK_FLAGS', 'bundles');
    const markup = await html(StorePage(p({ store: 'adaezeprints' })));
    expect(markup).toContain('data-testid="store-bundles"');
    expect(markup).toContain('/bundle/adaezeprints/fashion-business-kit');
    expect(markup).not.toContain('Everything Adaeze'); // draft
    expect(await digestOf(BundlePage(p({ store: 'adaezeprints', bundle: 'everything-adaeze' })))).toBe(
      'NEXT_HTTP_ERROR_FALLBACK;404',
    );
  });
});
