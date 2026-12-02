import type { ReactNode } from 'react';

import type { PageType } from '@/lib/analytics';

import { AndroidBanner } from './AndroidBanner';
import { PageView } from './PageView';
import { SiteFooter, SiteHeader } from './SiteHeader';

/** Banner, header, page, footer and the page_view event. */
export function PageShell({
  path,
  type,
  storeId,
  productId,
  children,
}: {
  path: string;
  type: PageType;
  /** F11: so the view counts for the right store or product. */
  storeId?: string;
  productId?: string;
  children: ReactNode;
}) {
  return (
    <>
      <AndroidBanner path={path} />
      <SiteHeader />
      <main className="mx-auto w-full max-w-page">{children}</main>
      <SiteFooter />
      <PageView type={type} path={path} storeId={storeId} productId={productId} />
    </>
  );
}
