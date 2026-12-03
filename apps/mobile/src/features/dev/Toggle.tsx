

import { ListItem, Toggle as Switch } from '@/components';

/** A labelled switch row for Dev settings. */
export function Toggle({
  title,
  subtitle,
  value,
  onChange,
  testID,
}: {
  title: string;
  subtitle: string;
  value: boolean;
  onChange: (v: boolean) => void;
  testID: string;
}) {
  return (
    <ListItem
      title={title}
      subtitle={subtitle}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          accessibilityLabel={title}
          testID={testID}
        />
      }
    />
  );
}
