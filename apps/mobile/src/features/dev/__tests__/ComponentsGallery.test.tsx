import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useMotionPreview } from '@/lib/motion/motion-preview';

import { ComponentsGallery } from '../ComponentsGallery';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

describe('Components gallery', () => {
  afterEach(async () => {
    await act(() => useMotionPreview.getState().setPreview('system'));
  });

  it.each(['dark', 'light'] as const)(
    'shows every component in %s, with Reduce Motion on',
    async (theme) => {
      await render(
        <SafeAreaProvider initialMetrics={metrics}>
          <ComponentsGallery />
        </SafeAreaProvider>,
      );
      await fireEvent.press(screen.getByTestId('gallery-tab-components'));
      await fireEvent.press(screen.getByTestId(`gallery-theme-${theme}`));
      await fireEvent.press(screen.getByTestId('gallery-motion-reduce'));
      expect(useMotionPreview.getState().preview).toBe('reduce');

      for (const title of [
        'Buttons',
        'Inputs',
        'Code boxes',
        'Choices',
        'Cards',
        'Badges and avatars',
        'Money',
        'Loading',
        'Rows and headers',
        'Empty and error',
        'Toast',
        'Sheet',
        'Vibration and motion',
      ]) {
        expect(screen.getByText(title)).toBeOnTheScreen();
      }
      expect(screen.getByTestId('btn-destructive')).toBeOnTheScreen();
      expect(screen.getByTestId('gallery-amount')).toHaveTextContent('₦12,345', { exact: true });
    },
  );
});
