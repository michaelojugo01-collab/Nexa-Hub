import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Card } from './Card';
import { Text } from './Text';

/**
 * A short titled group of `ListItem` rows in one card (Store tab, Profile). Pass rows that may
 * be null: the last one drawn loses its divider, and a group with no rows isn't drawn at all.
 */
export function ListGroup({
  title,
  children,
  className,
  testID,
}: {
  /** Leave out for a single row that needs no heading (Log out) */
  title?: string;
  children: ReactNode;
  className?: string;
  testID?: string;
}) {
  const rows = Children.toArray(children).filter((c) => isValidElement(c)) as ReactElement<{
    last?: boolean;
  }>[];
  if (!rows.length) return null;
  return (
    <View className={cn('gap-2', className)} testID={testID}>
      {title ? (
        <Text accessibilityRole="header" variant="overline" className="text-text-muted">
          {title}
        </Text>
      ) : null}
      <Card flush className="px-5">
        {rows.map((row, i) => (i === rows.length - 1 ? cloneElement(row, { last: true }) : row))}
      </Card>
    </View>
  );
}
