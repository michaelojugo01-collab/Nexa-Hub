import { render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/theme/ThemeProvider';

import { DesignTab } from '../design/DesignTab';

describe.each(['dark', 'light'] as const)('Design tab (%s)', (name) => {
  it('shows the fonts, glyph check, colour roles and motion demos', async () => {
    await render(
      <ThemeProvider name={name}>
        <DesignTab />
      </ThemeProvider>,
    );
    expect(screen.getByText('Glyph check')).toBeOnTheScreen();
    expect(screen.getAllByText('Adébáyọ̀ Olúwaṣẹ́un').length).toBe(2);
    expect(screen.getByText('surfaceRaised')).toBeOnTheScreen();
    expect(screen.getByLabelText('Press to feel the snappy spring')).toBeOnTheScreen();
  });
});
