const { defineConfig } = require('eslint/config');
const shared = require('@nexa/config/eslint');
const { designRules } = require('@nexa/config/eslint-design');

module.exports = defineConfig([
  shared,
  { ignores: ['.next/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
  // Same design rules as the app: no weights, raw colours, raw sizes or arbitrary classes.
  { files: ['src/**/*.{ts,tsx}'], rules: designRules },
  {
    // The one place that names the accent font (the wordmark loader).
    files: ['src/app/fonts.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  { files: ['src/**/__tests__/**', 'tests/**'], rules: { 'no-restricted-syntax': 'off' } },
]);
