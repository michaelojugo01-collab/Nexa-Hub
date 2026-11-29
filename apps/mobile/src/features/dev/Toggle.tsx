import { Switch } from 'react-native';

import { ListItem } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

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
  const { colors } = useTheme();
  return (
    <ListItem
      title={title}
      subtitle={subtitle}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: colors.primary, false: colors.borderStrong }}
          thumbColor={colors.surface}
          accessibilityLabel={title}
          testID={testID}
        />
      }
    />
  );
}
