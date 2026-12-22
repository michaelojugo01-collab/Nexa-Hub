import { isApiError } from '@nexa/api-contract';
import { MOCK_OTP_CODE } from '@nexa/mocks';

import { appVersion } from '@/features/legal/use-legal';
import { publicApi } from '@/lib/api/client';
import { logout, startSession } from '@/lib/auth/session';
import { secureStorage } from '@/lib/auth/secure-storage';

/** Dev settings (mock mode only): the people "Switch person" can become. */
export const DEV_PEOPLE = [
  { id: 'new', label: 'New person', phone: null },
  { id: 'amaka', label: 'Amaka (seller, no sales)', phone: '+2348077770000' },
  { id: 'adaeze', label: 'Adaeze (busy seller)', phone: '+2348031234567' },
  { id: 'chidi', label: 'Chidi (buyer)', phone: '+2348055550000' },
  { id: 'temi', label: 'Temi (UNILAG student seller)', phone: '+2348081110000' },
  { id: 'dayo', label: 'Dayo (student seller, under 18)', phone: '+2348099990000' },
] as const;

/** A fresh mock number (+234 809 …) that no fixture uses: a brand-new account. */
export function newMockPhone(random = Math.random) {
  const digits = Array.from({ length: 7 }, () => Math.floor(random() * 10)).join('');
  return `+234809${digits}`;
}

/**
 * Dev settings: sign out, then sign in as someone else with the mock code. A new account
 * accepts the documents the server names, like the sign-up step does, so it lands on the
 * first onboarding question. Mock mode only: never used with a real server.
 */
export async function devSwitchTo(phone: string) {
  await logout();
  const { challengeId } = await publicApi.requestOtp({ phone, channel: 'sms' });
  const body = { challengeId, code: MOCK_OTP_CODE, deviceId: await secureStorage.getDeviceId() };
  const session = await publicApi.verifyOtp(body).catch(async (e: unknown) => {
    if (!isApiError(e) || e.code !== 'ACCEPTANCE_REQUIRED') throw e;
    const acceptances = (e.details?.documents ?? []).map((d) => ({
      documentId: d.id,
      version: d.version,
    }));
    return publicApi.verifyOtp({ ...body, acceptances, appVersion: appVersion() });
  });
  await startSession(session);
  return session;
}
