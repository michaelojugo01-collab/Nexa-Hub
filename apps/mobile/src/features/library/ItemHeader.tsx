import type { ReactNode } from 'react';

import { IconButton, ScreenHeader } from '@/components';

/** The screen header with an optional report flag (paid content, posts, reviews). */
export function ItemHeader({
  title,
  subtitle,
  right,
  onReport,
  testID = 'item-header',
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  onReport?: () => void;
  testID?: string;
}) {
  return (
    <ScreenHeader
      title={title}
      subtitle={subtitle}
      right={
        <>
          {right}
          {onReport ? (
            <IconButton
              icon="flag-outline"
              onPress={onReport}
              accessibilityLabel="Report this content"
              className="-mr-3"
              testID={`${testID}-report`}
            />
          ) : null}
        </>
      }
      testID={testID}
    />
  );
}
