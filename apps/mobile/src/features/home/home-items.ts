import type {
  DiscoverHome,
  HomeCategorySection,
  HomeCollectionSection,
  HomeEventSection,
  HomePostSection,
  HomeProductSection,
  HomeSection,
  HomeStoreSection,
  HomeStudentSection,
} from '@nexa/api-contract';

/**
 * Home is a list of sections from the server (F10). This app renders the types it knows, in
 * the server's order, and quietly skips any other type (so the server can add sections
 * without an app release). What each type shows is the server's choice.
 */
export const KNOWN_SECTION_TYPES = [
  'featured',
  'trending',
  'from_stores_you_follow',
  'categories',
  'new_arrivals',
  'stores',
  // R3: members' and followers' posts from creators this person supports (server decides).
  'from_creators_you_support',
  // R4: physical items (only while physicalProducts is on; the server decides).
  'physical_trending',
  'physical_new',
  // R7: student listings, campus first (only while studentMarketplace is on).
  'student_marketplace',
  // R10: featured collections (only while featuredCollections is on; the server decides).
  'featured_collections',
  // R15: events coming up (only while events is on; the server decides).
  'events',
] as const;

export type HomeRow =
  | { kind: 'heading'; key: string; section: HomeSection }
  | { kind: 'products'; key: string; section: HomeProductSection | HomeStudentSection }
  | { kind: 'stores'; key: string; section: HomeStoreSection }
  | { kind: 'categories'; key: string; section: HomeCategorySection }
  | { kind: 'posts'; key: string; section: HomePostSection }
  | { kind: 'collections'; key: string; section: HomeCollectionSection }
  | { kind: 'events'; key: string; section: HomeEventSection };

const isKnown = (type: unknown): type is (typeof KNOWN_SECTION_TYPES)[number] =>
  (KNOWN_SECTION_TYPES as readonly unknown[]).includes(type);

/** The sections this app can show (known type, with items), in the server's order. */
export function knownSections(home: DiscoverHome | undefined): HomeSection[] {
  return (home?.sections ?? []).filter(
    (s) => isKnown(s?.type) && Array.isArray(s.items) && s.items.length > 0,
  );
}

export function isHomeEmpty(home: DiscoverHome) {
  return knownSections(home).length === 0;
}

/** `collections: false` and `events: false` hide those sections (their flag is off in the app). */
export function toHomeRows(
  home: DiscoverHome,
  opts: { collections?: boolean; events?: boolean } = {},
): HomeRow[] {
  const rows: HomeRow[] = [];
  for (const section of knownSections(home)) {
    if (section.type === 'featured_collections' && opts.collections === false) continue;
    if (section.type === 'events' && opts.events === false) continue;
    rows.push({ kind: 'heading', key: `h-${section.id}`, section });
    switch (section.type) {
      case 'stores':
        rows.push({ kind: 'stores', key: section.id, section });
        break;
      case 'categories':
        rows.push({ kind: 'categories', key: section.id, section });
        break;
      case 'from_creators_you_support':
        rows.push({ kind: 'posts', key: section.id, section });
        break;
      case 'featured_collections':
        rows.push({ kind: 'collections', key: section.id, section });
        break;
      case 'events':
        rows.push({ kind: 'events', key: section.id, section });
        break;
      default:
        rows.push({ kind: 'products', key: section.id, section });
    }
  }
  return rows;
}
