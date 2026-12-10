import { describe, expect, it } from 'vitest';

import { createApiClient, type ApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_ID_NUMBERS } from '../compliance/identity-verifier';
import { MOCK_OTP_CODE } from '../fixtures';
import { storeRecords } from '../fixtures/stores';
import { memoryPersistence, type MockPersistence } from '../persistence';

const TUNDE = '+2348066660000';
const AMAKA = '+2348077770000';
const DOB = '1994-05-12';

function setup(storesPersistence?: MockPersistence) {
  const backend = createMockBackend({ storesPersistence });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string): Promise<ApiClient> {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'phone-1' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { anon, user };
}

describe('the store Verified badge follows the owner’s verification (Tier 1 or above)', () => {
  it('Tier 0 sellers have no badge; a Tier 1 seller has it', async () => {
    const { anon } = setup();
    expect((await anon.getStore('studysmartabuja')).verified).toBe(false); // Tunde, Tier 0
    expect((await anon.getStore('amakaskincare')).verified).toBe(false); // Amaka, Tier 0
    expect((await anon.getStore('adaezeprints')).verified).toBe(true); // Adaeze, Tier 1
  });

  it('the badge appears as soon as the seller verifies, on the store and on /v1/me', async () => {
    const { anon, user } = setup();
    const tunde = await user(TUNDE);
    expect((await tunde.getMe()).store?.verified).toBe(false);
    await tunde.startTier1Verification({
      idType: 'bvn',
      number: MOCK_ID_NUMBERS.verified,
      dateOfBirth: DOB,
    });
    expect((await anon.getStore('studysmartabuja')).verified).toBe(true);
    expect((await tunde.getMe()).store?.verified).toBe(true);
  });

  it('a failed check leaves the badge off', async () => {
    const { anon, user } = setup();
    const amaka = await user(AMAKA);
    await amaka
      .startTier1Verification({
        idType: 'nin',
        number: MOCK_ID_NUMBERS.nameMismatch,
        dateOfBirth: DOB,
      })
      .catch(() => undefined);
    expect((await anon.getStore('amakaskincare')).verified).toBe(false);
  });

  it('a store saved with the old badge is corrected when the server starts', async () => {
    const saved = memoryPersistence();
    const old = storeRecords().find((s) => s.id === 'str_studysmart')!;
    await saved.save(
      JSON.stringify({
        stores: { [old.id]: { ...old, verified: true, bio: 'Edited' } },
        follows: {},
        seq: 1,
      }),
    );
    const { anon } = setup(saved);
    const store = await anon.getStore('studysmartabuja');
    expect(store).toMatchObject({ verified: false, bio: 'Edited' });
  });
});
