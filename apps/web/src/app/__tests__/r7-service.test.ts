import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getProductPage } from '@/lib/data';

import ProductPage from '../[store]/[product]/page';

vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }));
afterEach(() => vi.unstubAllEnvs());

const SERVICE = {
  store: 'temistudyhub',
  product: 'economics-tutoring-100-and-200-level',
};

describe('campus services on the web (R7)', () => {
  it('shows packages and "Booking opens soon", never Buy or WhatsApp', async () => {
    vi.stubEnv('MOCK_FLAGS', 'studentMarketplace');
    const page = (await ProductPage({ params: Promise.resolve(SERVICE) })) as ReactElement;
    const markup = renderToStaticMarkup(page);
    expect(markup).toContain('data-testid="product-packages"');
    expect(markup).toContain('Exam prep');
    expect(markup).toContain('Booking opens soon');
    expect(markup).toContain('Follow the seller in the app');
    expect(markup).not.toContain('Buy in the app');
    expect(markup).not.toMatch(/whatsapp/i);
    expect(markup).toContain('https://schema.org/OutOfStock');
  });

  it('says where to order once services are open (R9)', async () => {
    vi.stubEnv('MOCK_FLAGS', 'studentMarketplace,services');
    const page = (await ProductPage({ params: Promise.resolve(SERVICE) })) as ReactElement;
    const markup = renderToStaticMarkup(page);
    expect(markup).toContain('Order in the app');
    expect(markup).toContain('Delivered in 1 day');
    expect(markup).not.toContain('Booking opens soon');
    expect(markup).toContain('https://schema.org/InStock');
  });

  it('has no trace of the service while the flag is off', async () => {
    vi.stubEnv('MOCK_FLAGS', '');
    const page = await getProductPage(SERVICE.store, SERVICE.product).catch(() => null);
    expect(page?.kind).toBe('not-found');
  });
});
