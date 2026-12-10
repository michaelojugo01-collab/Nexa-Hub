import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { defineConfig } = require('eslint/config');
const shared = require('@nexa/config/eslint');

export default defineConfig([
  shared,
  { ignores: ['dist/**', 'playwright-report/**', 'test-results/**', '*.config.cjs'] },
]);
