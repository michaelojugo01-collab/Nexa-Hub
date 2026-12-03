import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { renderWithProviders } from '@/test/render';
import { useTheme } from '@/theme/ThemeProvider';
import { useThemePreference } from '@/theme/theme-preference';

import { AppearanceSheet } from '../AppearanceSheet';

function ThemeName() {
  return <Text testID="theme-name">{useTheme().name}</Text>;
}

describe('Appearance', () => {
  afterEach(async () => {
    await act(() => useThemePreference.getState().setPreference('system'));
  });

  it('switches the whole app between dark and light and remembers the choice', async () => {
    jest.useFakeTimers();
    await renderWithProviders(
      <>
        <ThemeName />
        <AppearanceSheet visible onClose={() => {}} />
      </>,
    );
    await act(() => jest.advanceTimersByTimeAsync(600)); // the sheet's entry

    await fireEvent.press(screen.getByTestId('appearance-light'));
    expect(screen.getByTestId('theme-name')).toHaveTextContent('light');

    await fireEvent.press(screen.getByTestId('appearance-dark'));
    expect(screen.getByTestId('theme-name')).toHaveTextContent('dark');
    expect(useThemePreference.getState().preference).toBe('dark');
    jest.useRealTimers();
  });
});
