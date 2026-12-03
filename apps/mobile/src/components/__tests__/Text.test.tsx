import { render, screen } from '@testing-library/react-native';

import { Text, variantFromClass } from '../Text';

// Big phone text is honoured up to a cap per style (typeScale.maxScale), so every screen's
// text goes through this component (lint forbids React Native's Text elsewhere).
describe('Text size cap', () => {
  it.each([
    ['font-display text-title uppercase', 'title'],
    ['text-body-sm text-text-muted', 'bodySm'],
    ['text-xs text-text-muted', 'caption'],
    ['text-lg font-display text-text', 'subheading'],
    ['text-lg text-text', 'bodyLg'],
    ['flex-1 text-text', undefined],
  ])('reads %s as %s', (className, variant) => {
    expect(variantFromClass(className)).toBe(variant);
  });

  it('caps by the size class, else like body text', async () => {
    await render(
      <>
        <Text className="font-display text-title" testID="title">
          Title
        </Text>
        <Text className="text-caption" testID="caption">
          Small
        </Text>
        <Text testID="plain">Plain</Text>
        <Text variant="heading" testID="variant">
          Heading
        </Text>
      </>,
    );
    expect(screen.getByTestId('title').props.maxFontSizeMultiplier).toBe(1.3);
    expect(screen.getByTestId('caption').props.maxFontSizeMultiplier).toBe(1.8);
    expect(screen.getByTestId('plain').props.maxFontSizeMultiplier).toBe(2);
    expect(screen.getByTestId('variant').props.maxFontSizeMultiplier).toBe(1.4);
  });
});
