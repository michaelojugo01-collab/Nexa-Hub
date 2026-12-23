import path from 'node:path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** The live panel only ever talks to the real API. The build stops here if it wouldn't. */
if (process.env.VITE_ADMIN_ENV?.toLowerCase() === 'production') {
  const url = process.env.VITE_API_URL ?? '';
  if (!url.startsWith('https://'))
    throw new Error('A production panel needs an https VITE_API_URL.');
}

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
