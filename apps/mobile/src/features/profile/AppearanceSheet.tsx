import Ionicons from '@expo/vector-icons/Ionicons';

import { ListItem, Sheet } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';
import { useThemePreference, type ThemePreference } from '@/theme/theme-preference';

export const appearanceLabels: Record<ThemePreference, string> = {
  system: 'Same as my phone',
  dark: 'Dark',
  light: 'Light',
};

const OPTIONS: ThemePreference[] = ['system', 'dark', 'light'];

/** Profile → Appearance: dark, light, or the phone's setting. Saved on this phone only. */
export function AppearanceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const preference = useThemePreference((s) => s.preference);
  const setPreference = useThemePreference((s) => s.setPreference);

  return (
    <Sheet visible={visible} onClose={onClose} title="Appearance" testID="appearance-sheet">
      {OPTIONS.map((option, i) => {
        const selected = option === preference;
        return (
          <ListItem
            key={option}
            title={appearanceLabels[option]}
            testID={`appearance-${option}`}
            onPress={() => {
              setPreference(option);
              onClose();
            }}
            right={
              selected ? (
                <Ionicons
                  name="checkmark-circle"
                  size={22}
                  color={colors.accent}
                  accessibilityLabel="Selected"
                />
              ) : undefined
            }
            last={i === OPTIONS.length - 1}
          />
        );
      })}
    </Sheet>
  );
}
