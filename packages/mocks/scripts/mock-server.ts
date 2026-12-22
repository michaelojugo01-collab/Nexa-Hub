/**
 * `pnpm mock:server` — the shared local mock server (F12). One process, one set of pretend
 * servers: the phone (EXPO_PUBLIC_MOCK_SERVER_URL) and the admin panel (VITE_API_URL) use the
 * same data. Settings: MOCK_PORT (4010), MOCK_HOST (0.0.0.0 = reachable on the LAN),
 * MOCK_DELAY_MS (300), MOCK_FAILURE_RATE (0), MOCK_DROP_RATE (0), MOCK_CATALOGUE_SIZE (5000).
 * State lives in memory: restart or POST /__mock/reset to go back to the fixtures.
 */
import { networkInterfaces } from 'node:os';

import { createMockBackend } from '../src/backend';
import { createMockHttpServer } from '../src/http/server';

const num = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && process.env[name] !== '' && process.env[name] !== undefined
    ? value
    : fallback;
};

const port = num('MOCK_PORT', 4010);
const host = process.env.MOCK_HOST ?? '0.0.0.0';

const backend = createMockBackend({
  catalogueSize: num('MOCK_CATALOGUE_SIZE', 5000),
  seedReferrals: true,
});
const { server, settings } = createMockHttpServer(backend, {
  delayMs: num('MOCK_DELAY_MS', 300),
  failureRate: num('MOCK_FAILURE_RATE', 0),
  dropRate: num('MOCK_DROP_RATE', 0),
});

server.listen(port, host, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i!.address}:${port}`);
  console.log(`Nexa mock server on http://localhost:${port}`);
  for (const url of lan) console.log(`  on your network: ${url}  (EXPO_PUBLIC_MOCK_SERVER_URL)`);
  console.log(
    `  delay ${settings.delayMs} ms · failures ${settings.failureRate} · drops ${settings.dropRate}`,
  );
  console.log('  reset: POST /__mock/reset · settings: GET/PUT /__mock/settings');
});
