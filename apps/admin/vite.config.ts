import path from 'node:path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5174,
    // Never indexed, even in development.
    headers: { 'X-Robots-Tag': 'noindex, nofollow' },
  },
  preview: { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Whole flows, typed key by key, and pages fetched when opened: over 5 s on GitHub's machines.
    testTimeout: 20_000,
  },
});
