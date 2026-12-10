import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end: the panel (Vite dev server) against the shared mock server, as on a desk.
 * `pnpm --filter @nexa/admin test:e2e`. Uses the Chromium that matches @playwright/test 1.63.0.
 */
const PANEL = 5175;
const MOCK = 4011;

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list',
  // One shared mock server, reset before each test: run the specs one at a time.
  workers: 1,
  use: { baseURL: `http://localhost:${PANEL}`, trace: 'off', ...devices['Desktop Chrome'] },
  webServer: [
    {
      command: 'pnpm --filter @nexa/mocks mock:server',
      url: `http://localhost:${MOCK}/__mock/health`,
      reuseExistingServer: false,
      env: {
        MOCK_PORT: String(MOCK),
        MOCK_HOST: '127.0.0.1',
        MOCK_DELAY_MS: '0',
        MOCK_CATALOGUE_SIZE: '0',
      },
    },
    {
      command: `vite --port ${PANEL} --strictPort`,
      url: `http://localhost:${PANEL}`,
      reuseExistingServer: false,
      env: { VITE_API_URL: `http://localhost:${MOCK}` },
    },
  ],
});
