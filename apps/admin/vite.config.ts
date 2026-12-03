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
  // An internal desktop tool on a fast connection: one ~690 kB bundle (215 kB gzipped) is fine.
  build: { chunkSizeWarningLimit: 800 },
  preview: { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
