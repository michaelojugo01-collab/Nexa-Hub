import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it } from 'vitest';

import { createAdminClient, createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { createMockHttpServer } from '../http/server';

const servers: { close: () => void }[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

async function start(random = () => 0.5) {
  const backend = createMockBackend();
  const { server, settings } = createMockHttpServer(backend, { delayMs: 0 }, random);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { backend, base, settings };
}

async function adminAs(base: string, email: string) {
  let token: string | null = null;
  const c = createAdminClient({ baseUrl: base, getToken: () => token, onSessionEnded() {} });
  const { twoStepToken } = await c.signIn({ email, password: 'nexa-admin' });
  token = (await c.twoStep({ twoStepToken, code: '123456' })).accessToken;
  return c;
}

describe('shared local mock server (F12)', () => {
  it('serves the app and the admin panel from the same pretend servers', async () => {
    const { base } = await start();
    const app = createApiClient({ baseUrl: base });
    const ola = await adminAs(base, 'ola@nexahub.ng');
    await ola.setKillSwitch('checkout', {
      switchedOff: true,
      reason: 'Provider incident: duplicate charges.',
      expectedVersion: 1,
    });
    // The phone (another client of the same server) is refused at checkout.
    const { challengeId } = await app.requestOtp({ phone: '+2348055550000', channel: 'sms' });
    const s = await app.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    const chidi = createApiClient({
      baseUrl: base,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    await expect(
      chidi.createOrder(
        { productId: 'prd_002', expectedPrice: { amountKobo: 1, currency: 'NGN' } } as never,
        'k1',
      ),
    ).rejects.toMatchObject({ code: 'CHECKOUT_DISABLED', status: 503 });
  });

  it('resets every server with POST /__mock/reset', async () => {
    const { base } = await start();
    const ola = await adminAs(base, 'ola@nexahub.ng');
    await ola.updateFlag('tips', {
      enabled: true,
      reason: 'Trying tips with the team.',
      expectedVersion: 1,
    });
    expect((await createApiClient({ baseUrl: base }).getAppFlags()).flags.tips).toBe(true);
    expect((await fetch(`${base}/__mock/reset`, { method: 'POST' })).status).toBe(204);
    expect((await createApiClient({ baseUrl: base }).getAppFlags()).flags.tips).toBe(false);
    // Sessions are gone too.
    await expect(ola.getMe()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('changes delay, failures and drops at runtime', async () => {
    let next = 0.5;
    const { base, settings } = await start(() => next);
    const put = await fetch(`${base}/__mock/settings`, {
      method: 'PUT',
      body: JSON.stringify({
        failureRate: 0.6,
        dropRate: 0.2,
        delayMs: 5,
        flags: { smsDown: true },
      }),
    });
    expect(await put.json()).toMatchObject({ failureRate: 0.6, dropRate: 0.2, delayMs: 5 });
    expect(settings.flags.smsDown).toBe(true);
    const app = createApiClient({ baseUrl: base });
    next = 0.5; // < 0.6: failure
    await expect(app.getAppFlags()).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
    next = 0.1; // < 0.2: dropped connection → NETWORK_ERROR
    await expect(app.getAppFlags()).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    next = 0.9;
    await expect(app.requestOtp({ phone: '+2348055550000', channel: 'sms' })).rejects.toMatchObject(
      {
        code: 'SMS_UNAVAILABLE',
      },
    );
  });

  it('answers CORS preflights for the panel and is never indexed', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/admin/v1/me`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5174',
        'Access-Control-Request-Headers': 'authorization',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5174');
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });
});
