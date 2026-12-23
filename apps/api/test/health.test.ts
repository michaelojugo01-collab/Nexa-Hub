import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { startApp } from './app.js';

describe('health', () => {
  it('is alive, ready, and every module is loaded', async () => {
    const app = await startApp();
    expect(await app.call('/health')).toMatchObject({ status: 200, body: { status: 'ok' } });
    expect(await app.call('/ready')).toMatchObject({
      status: 200,
      body: { status: 'ready', checks: { database: 'ok', redis: 'ok' } },
    });
    const modules = readdirSync(new URL('../src/modules', import.meta.url), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(modules).toHaveLength(19);
    for (const name of modules)
      expect((await app.call(`/health/${name}`)).body).toMatchObject({
        module: name,
        status: 'ok',
      });
    await app.close();
  });

  it('is alive but not ready without its database, and doesn’t say why', async () => {
    const app = await startApp({ db: () => Promise.reject(new Error('host db.internal')) });
    expect((await app.call('/health')).status).toBe(200);
    const res = await app.call('/ready');
    expect([res.status, res.body]).toEqual([
      503,
      { status: 'not ready', checks: { database: 'down', redis: 'ok' } },
    ]);
    await app.close();
  });

  it('shows the API pages everywhere but in production', async () => {
    const local = await startApp();
    expect((await local.call('/docs')).text).toContain('/docs/redoc.standalone.js');
    expect((await local.call('/docs/redoc.standalone.js')).status).toBe(200);
    await local.close();
    const live = await startApp({ appEnv: 'production' });
    expect((await live.call('/docs')).status).toBe(404);
    await live.close();
  });
});
