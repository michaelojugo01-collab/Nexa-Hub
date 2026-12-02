import type { AnalyticsSection } from '@nexa/api-contract';

/** Section names and what each screen shows (F11). Session B adds traffic, products, content and timing screens. */
export const SECTIONS: { key: AnalyticsSection; title: string; built: boolean }[] = [
  { key: 'revenue', title: 'Revenue', built: true },
  { key: 'sales', title: 'Sales', built: true },
  { key: 'customers', title: 'Customers', built: true },
  { key: 'traffic', title: 'Traffic & conversion', built: false },
  { key: 'products', title: 'Products', built: false },
  { key: 'content', title: 'Content engagement', built: false },
  { key: 'timing', title: 'Timing', built: false },
  { key: 'subscriptions', title: 'Subscriptions', built: false },
  { key: 'tips', title: 'Tips', built: false },
  { key: 'referrals', title: 'Referrals', built: false },
  { key: 'physical', title: 'Physical products', built: false },
  { key: 'services', title: 'Services', built: false },
];

export const sectionTitle = (key: string) => SECTIONS.find((s) => s.key === key)?.title ?? key;
