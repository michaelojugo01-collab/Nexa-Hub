import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Every answer the mock server gives is checked against openapi.yaml (audit C-03).
    setupFiles: ['./src/__tests__/contract-setup.ts'],
  },
});
