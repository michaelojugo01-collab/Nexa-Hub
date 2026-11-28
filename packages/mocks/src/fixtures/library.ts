import { LIBRARY_DEFAULT_DOWNLOAD_LIMIT, type LibraryProgress } from '@nexa/api-contract';

/**
 * Library fixtures (F5): who bought what, in every access mode and state. The mock library
 * server keeps its own copies and changes them (devices, downloads, progress).
 *
 * Chidi (+2348055550000, buyer) has one of everything. Adaeze (seller) has one PDF.
 */

export type DeviceRecord = {
  id: string;
  name: string;
  platform: 'ios' | 'android' | 'unknown';
  firstUsedAt: string;
  lastUsedAt: string;
};

export type EntitlementFixture = {
  id: string;
  userId: string;
  productId: string;
  purchasedAt: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
  downloadLimit?: number;
  downloadsUsed?: number;
  /** Devices already using it (other phones). */
  devices?: DeviceRecord[];
  progress?: LibraryProgress | null;
  /** The buyer's stamped copy already exists (later opens are instant). */
  stamped?: boolean;
};

const otherPhones: DeviceRecord[] = [
  {
    id: 'dev_fixture_tecno',
    name: 'Tecno Spark 20',
    platform: 'android',
    firstUsedAt: '2026-09-02T08:00:00Z',
    lastUsedAt: '2026-11-25T19:30:00Z',
  },
  {
    id: 'dev_fixture_iphone',
    name: 'iPhone 12',
    platform: 'ios',
    firstUsedAt: '2026-09-10T12:00:00Z',
    lastUsedAt: '2026-11-20T07:45:00Z',
  },
];

const pdfAt = (page: number, updatedAt: string): LibraryProgress => ({
  page,
  pageCount: 12,
  positionSec: null,
  durationSec: null,
  updatedAt,
});

/** Newest purchase first. */
export const entitlementFixtures: EntitlementFixture[] = [
  // PDF, read up to page 5 on another phone, 1 of 5 downloads used.
  {
    id: 'ent_c01',
    userId: 'usr_chidi',
    productId: 'prd_002',
    purchasedAt: '2026-11-20T10:00:00Z',
    downloadsUsed: 1,
    progress: pdfAt(5, '2026-11-26T21:04:00Z'),
    stamped: true,
  },
  // Video (STREAM_ONLY), watched to 0:04 of the 0:10 sample; access ends 1 March 2027.
  {
    id: 'ent_c02',
    userId: 'usr_chidi',
    productId: 'prd_004',
    purchasedAt: '2026-11-15T10:00:00Z',
    expiresAt: '2027-03-01T00:00:00Z',
    progress: {
      page: null,
      pageCount: null,
      positionSec: 4,
      durationSec: 10,
      updatedAt: '2026-11-25T18:00:00Z',
    },
  },
  // Audio (DOWNLOAD_LIMITED).
  { id: 'ent_c03', userId: 'usr_chidi', productId: 'prd_039', purchasedAt: '2026-11-12T10:00:00Z' },
  // LINK (Notion). The link only comes from the access endpoint.
  { id: 'ent_c04', userId: 'usr_chidi', productId: 'prd_029', purchasedAt: '2026-11-10T10:00:00Z' },
  // A ZIP of design files, 3 downloads allowed.
  {
    id: 'ent_c05',
    userId: 'usr_chidi',
    productId: 'prd_001',
    purchasedAt: '2026-11-05T10:00:00Z',
    downloadLimit: 3,
    downloadsUsed: 1,
  },
  // A PDF already used on two other phones: this phone gets DEVICE_LIMIT_REACHED.
  {
    id: 'ent_c06',
    userId: 'usr_chidi',
    productId: 'prd_014',
    purchasedAt: '2026-10-28T10:00:00Z',
    devices: otherPhones,
    stamped: true,
  },
  // All 5 downloads used: opening in the app still works, downloading doesn't.
  {
    id: 'ent_c07',
    userId: 'usr_chidi',
    productId: 'prd_016',
    purchasedAt: '2026-10-20T10:00:00Z',
    downloadsUsed: 5,
    progress: pdfAt(12, '2026-10-22T08:00:00Z'),
    stamped: true,
  },
  // A product that was unpublished later: stays in the library and still opens.
  { id: 'ent_c08', userId: 'usr_chidi', productId: 'prd_034', purchasedAt: '2026-10-01T10:00:00Z' },
  // Access ended on 1 November.
  {
    id: 'ent_c09',
    userId: 'usr_chidi',
    productId: 'prd_010',
    purchasedAt: '2026-08-01T10:00:00Z',
    expiresAt: '2026-11-01T00:00:00Z',
  },
  // Refunded (F6 will revoke for real).
  {
    id: 'ent_c10',
    userId: 'usr_chidi',
    productId: 'prd_012',
    purchasedAt: '2026-07-14T10:00:00Z',
    revokedAt: '2026-07-20T09:00:00Z',
  },
  // Adaeze (seller) bought one guide.
  {
    id: 'ent_a01',
    userId: 'usr_adaeze',
    productId: 'prd_008',
    purchasedAt: '2026-11-01T10:00:00Z',
  },
];

export const DEFAULT_DOWNLOAD_LIMIT = LIBRARY_DEFAULT_DOWNLOAD_LIMIT;
