import { createAdminClient, createApiClient } from '@nexa/api-contract';
import { describe, expect, it } from 'vitest';

import { isOlder, type AppStatusFlags } from '../app-status';
import { createMockBackend } from '../backend';

/** Final front-end pass, addition 3: the server decides if an app may be used. */
function setup(flags: AppStatusFlags) {
  const fetch = createMockBackend().fetch({
    getFlags: () => ({ smsDown: false, rateLimited: false, offline: false, ...flags }),
  });
  return { api: createApiClient({ baseUrl: 'https://t', fetch }), fetch };
}
const phone = { platform: 'android', version: '1.4.0' } as const;

describe('app status', () => {
  it('compares versions as numbers, not as text', () => {
    expect(isOlder('1.9.0', '1.10.0')).toBe(true);
    expect(isOlder('1.10.0', '1.9.9')).toBe(false);
    expect(isOlder('2.0', '2.0.0')).toBe(false);
  });

  it('is ok by default, and refuses a question without a version', async () => {
    const { api } = setup({});
    expect(await api.getAppStatus(phone)).toMatchObject({ state: 'ok', message: null });
    await expect(api.getAppStatus({ ...phone, version: 'new' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('asks only versions below the minimum to update', async () => {
    const { api } = setup({ minimumVersion: '1.5.0' });
    expect((await api.getAppStatus(phone)).state).toBe('update_required');
    expect((await api.getAppStatus({ ...phone, version: '1.5.0' })).state).toBe('ok');
  });

  it('maintenance closes everything but the status itself and the panel', async () => {
    const { api, fetch } = setup({ maintenance: true, minimumVersion: '9.0.0' });
    expect((await api.getAppStatus(phone)).state).toBe('maintenance');
    await expect(api.getDiscoverHome()).rejects.toMatchObject({ status: 503, code: 'MAINTENANCE' });
    const panel = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => null,
      onSessionEnded: () => {},
    });
    const signIn = panel.signIn({ email: 'ola@nexahub.ng', password: 'nexa-admin' });
    expect((await signIn).twoStepToken).toBeTruthy();
  });
});
