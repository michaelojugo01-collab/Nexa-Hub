import { api, publicApi } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { startSession } from '@/lib/auth/session';
import { isApiError } from '@nexa/api-contract';
import { MOCK_OTP_CODE } from '@nexa/mocks';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { useGuidance } from '@/lib/guidance/store';

/** Signs in through the real client and mock server, exactly like the code screen does. */
export async function signInAs(phone: string) {
  const { challengeId } = await publicApi.requestOtp({ phone, channel: 'sms' });
  const body = { challengeId, code: MOCK_OTP_CODE, deviceId: await secureStorage.getDeviceId() };
  const session = await publicApi.verifyOtp(body).catch(async (e: unknown) => {
    // F13: a new account accepts the documents the server names (like the sign-up step).
    if (!isApiError(e) || e.code !== 'ACCEPTANCE_REQUIRED') throw e;
    const acceptances = (e.details?.documents ?? []).map((d) => ({
      documentId: d.id,
      version: d.version,
    }));
    return publicApi.verifyOtp({ ...body, acceptances, appVersion: 'test' });
  });
  await startSession(session);
  return session;
}

/** F13: becomes a seller the way the sheet does, accepting the seller documents shown. */
export async function becomeSeller() {
  const docs = await api.listLegalDocuments();
  const acceptances = docs.data
    .filter((d) => d.id === 'seller_agreement' || d.id === 'prohibited_items')
    .map((d) => ({ documentId: d.id, version: d.version }));
  return api.becomeSeller({ acceptances, appVersion: 'test' });
}

/** Clears app state between tests (the mock server keeps its own state per test file). */
export async function resetAppState() {
  const { __keychain } = require('@/lib/auth/keychain') as { __keychain: Map<string, string> };
  __keychain.clear();
  queryClient.clear();
  useGuidance.getState().resetLocal();
  useGuidance.setState({ targets: {}, active: null, blockers: {} });
  (
    jest.requireMock('expo-notifications') as { __notifications: { reset: () => void } }
  ).__notifications.reset();
  useMockControl.setState({
    smsDown: false,
    rateLimited: false,
    offline: false,
    uploadsFail: false,
    networkDrops: false,
    filesRejected: false,
    shortSignedUrls: false,
    actAsNewDevice: false,
    throttle4g: false,
    checkoutDisabled: false,
    fastTransfers: false,
    linkSharedDevices: false,
  });
  useAuthStore.setState({
    status: 'signedOut',
    user: null,
    accessToken: null,
    refreshToken: null,
    onboarding: false,
    lastSignOutReason: null,
    localAvatarUri: null,
  });
}

export function keychainValue(key: string) {
  const { __keychain } = require('@/lib/auth/keychain') as { __keychain: Map<string, string> };
  return __keychain.get(key);
}
