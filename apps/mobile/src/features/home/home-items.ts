import type { DiscoverHome, ProductSummary, StoreSummary } from '@nexa/api-contract';

/** Flattened rows for the Home FlashList: section headings span both columns, products fill a grid. */
export type HomeItem =
  | { kind: 'heading'; key: string; title: string }
  | { kind: 'stores'; key: string; stores: StoreSummary[] }
  | { kind: 'product'; key: string; product: ProductSummary };

export function isHomeEmpty(home: DiscoverHome) {
  return home.sections.every((s) => s.items.length === 0);
}

export function toHomeItems(home: DiscoverHome): HomeItem[] {
  const items: HomeItem[] = [];
  for (const section of home.sections) {
    if (section.items.length === 0) continue;
    if (section.type === 'stores') {
      items.push({ kind: 'heading', key: `h-${section.id}`, title: section.title });
      items.push({ kind: 'stores', key: section.id, stores: section.items });
    } else if (section.type !== 'categories') {
      items.push({ kind: 'heading', key: `h-${section.id}`, title: section.title });
      for (const product of section.items) {
        items.push({ kind: 'product', key: `${section.id}-${product.id}`, product });
      }
    }
  }
  return items;
}
