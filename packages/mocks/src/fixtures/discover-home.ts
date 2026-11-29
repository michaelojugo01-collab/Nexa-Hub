import type { DiscoverHome } from '@nexa/api-contract';

import { categories } from './categories';
import { products } from './products';
import { stores, toSummary } from './stores';

/** A static Home (fixture snapshot) for tests; the mock server builds the live one. */
export const discoverHome: DiscoverHome = {
  sections: [
    {
      id: 'sec_trending',
      type: 'trending',
      title: 'Trending this week',
      items: [...products].sort((a, b) => Number(b.featured) - Number(a.featured)).slice(0, 8),
    },
    { id: 'sec_new', type: 'new_arrivals', title: 'New arrivals', items: products.slice(0, 10) },
    { id: 'sec_categories', type: 'categories', title: 'Browse categories', items: categories },
    {
      id: 'sec_stores',
      type: 'stores',
      title: 'Stores to explore',
      items: stores.filter((s) => s.verified && s.visibility === 'public').map(toSummary),
    },
  ],
};

export const discoverHomeEmpty: DiscoverHome = { sections: [] };
