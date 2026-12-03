import type { AnalyticsSection } from '@nexa/api-contract';

/**
 * Section names (F11). `standalone` sections have no figures of their own in the catalogue
 * (they show the server's heatmap or products table), so they are always listed. The others
 * are listed only when the catalogue has a figure for them: release-module figures are
 * dropped while their flag is off, so their section stays hidden.
 */
export type SectionInfo = {
  key: AnalyticsSection;
  title: string;
  built: boolean;
  standalone?: boolean;
};

export const SECTIONS: SectionInfo[] = [
  { key: 'revenue', title: 'Revenue', built: true },
  { key: 'sales', title: 'Sales', built: true },
  { key: 'customers', title: 'Customers', built: true },
  { key: 'traffic', title: 'Traffic & conversion', built: true },
  { key: 'products', title: 'Products', built: false, standalone: true },
  { key: 'content', title: 'Content engagement', built: true },
  { key: 'timing', title: 'Timing', built: true, standalone: true },
  { key: 'subscriptions', title: 'Subscriptions', built: true },
  { key: 'tips', title: 'Tips', built: true },
  { key: 'referrals', title: 'Referrals', built: true },
  { key: 'physical', title: 'Physical products', built: true },
  { key: 'services', title: 'Services', built: true },
];

export const sectionTitle = (key: string) => SECTIONS.find((s) => s.key === key)?.title ?? key;

/** The sections to list: built, and standalone or with at least one visible figure. */
export function visibleSections(catalogue: { section: string }[] | undefined): SectionInfo[] {
  return SECTIONS.filter(
    (s) => s.built && (s.standalone || !!catalogue?.some((m) => m.section === s.key)),
  );
}
