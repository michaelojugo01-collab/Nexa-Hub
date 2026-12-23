import type { ReactNode } from 'react';

import { ScreenHeader } from '@/components';

/** The screen header of discovery screens (a title is optional: a store has its own). */
export function TopBar({
  title,
  right,
  testID = 'top-bar',
}: {
  title?: string;
  right?: ReactNode;
  testID?: string;
}) {
  return <ScreenHeader title={title} right={right} testID={testID} />;
}
