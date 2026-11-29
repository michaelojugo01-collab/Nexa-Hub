import type { MockAuthServer } from '../auth/server';
import type { MockEarningsServer } from '../earnings/server';
import { storeRecords } from '../fixtures/stores';
import type { MockOrderServer } from '../orders/server';
import { memoryPersistence, type MockPersistence } from '../persistence';
import { MockProductServer, type MockProductServerOptions } from '../products/server';
import { MockStoreServer } from '../stores/server';
import { generateCatalogue, type Catalogue, type CatalogueOptions } from './catalogue';
import { MockSearchServer } from './server';

export type SearchBackendOptions = {
  auth: MockAuthServer;
  /** Size of the generated catalogue; `false` (or 0 products) = only the hand-written fixtures. */
  catalogue?: CatalogueOptions | false;
  storesPersistence?: MockPersistence;
  productsPersistence?: MockPersistence;
  products?: Omit<MockProductServerOptions, 'auth' | 'stores' | 'persistence' | 'catalogue'>;
  orders?: MockOrderServer;
  earnings?: MockEarningsServer;
  now?: () => number;
};

/**
 * Stores, products and search mocks over the generated catalogue (F10), wired together. The
 * app's client.ts and tests use it; orders and earnings (trending sales) can be added later
 * with `search.attachSales`.
 */
export function createSearchBackend(options: SearchBackendOptions) {
  let built: Catalogue | null = null;
  /** Built on first use, so the app starts without waiting for 5,000 products. */
  const catalogue = (): Catalogue =>
    (built ??=
      options.catalogue === false
        ? { stores: [], products: [], recentSales: new Map() }
        : generateCatalogue(
            { now: options.now?.(), ...options.catalogue },
            storeRecords().flatMap((s) => [s.slug, ...(s.previousSlug ? [s.previousSlug] : [])]),
          ));
  const stores = new MockStoreServer({
    auth: options.auth,
    persistence: options.storesPersistence ?? memoryPersistence(),
    now: options.now,
    catalogue: () => catalogue().stores,
  });
  const products = new MockProductServer({
    ...options.products,
    auth: options.auth,
    stores,
    persistence: options.productsPersistence ?? memoryPersistence(),
    now: options.now ?? options.products?.now,
    catalogue: () => catalogue().products,
  });
  const search = new MockSearchServer({
    auth: options.auth,
    stores,
    products,
    orders: options.orders,
    earnings: options.earnings,
    catalogueSales: () => catalogue().recentSales,
    now: options.now,
  });
  return {
    stores,
    products,
    search,
    get catalogue() {
      return catalogue();
    },
  };
}
