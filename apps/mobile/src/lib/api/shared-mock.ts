import { config } from '@/lib/config';

/**
 * The shared local mock server (F12, `pnpm mock:server`). Only its control endpoints live here;
 * API calls go through `api`/`publicApi` like everywhere else.
 */
export const sharedMockUrl = config.useMocks ? config.mockServerUrl : null;

/** Back to the fixtures for EVERYONE using the shared server (phone and admin panel). */
export async function resetSharedMock() {
  if (!sharedMockUrl) return;
  const res = await fetch(`${sharedMockUrl}/__mock/reset`, { method: 'POST' });
  if (!res.ok) throw new Error(`Reset failed (${res.status})`);
}
