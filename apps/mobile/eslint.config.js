const { defineConfig } = require('eslint/config');
const shared = require('@nexa/config/eslint');
const { designRules } = require('@nexa/config/eslint-design');

module.exports = defineConfig([
  shared,
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      ...designRules,
      // All text goes through our Text: it caps the phone's text size per style.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Text'],
              message:
                "Use Text from '@/components': it caps the phone's text-size setting per style so big type never breaks a layout.",
            },
          ],
        },
      ],
    },
  },
  {
    // Our Text and AccentText wrap React Native's Text.
    files: [
      'src/components/Text.tsx',
      'src/components/AccentText.tsx',
      '**/__tests__/**',
      'src/app-tests/**',
      'src/test/**',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // The one place allowed to name the accent font.
    files: [
      'src/components/AccentText.tsx',
      'src/theme/use-app-fonts.ts',
      'src/theme/use-app-fonts.web.ts',
    ],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // Tests and image-processing maths use pixel sizes as data, not as styles; the design
    // rules (including raw sizes) apply to screens and components only.
    files: [
      '**/__tests__/**',
      'src/app-tests/**',
      'src/test/**',
      'src/features/stores/images/prepare-image.ts',
    ],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // jest.mock factories must use require(), so allow it in tests only.
    files: ['**/__tests__/**', 'src/app-tests/**', 'src/test/**', 'jest.setup.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);
