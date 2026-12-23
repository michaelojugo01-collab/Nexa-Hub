/**
 * Use with: jest.mock('@/lib/config', () => require('@/test/mock-config'));
 * Turns mock mode on with no delay and a 30-second access token.
 */
export const config = {
  apiUrl: 'https://test.nexahub.ng',
  useMocks: true,
  realModules: '',
  localApiUrl: 'http://localhost:4000',
  devTools: true,
  mockDelayMs: 0,
  mockFailureRate: 0,
  mockUploadFailureRate: 0,
  mockFileRejectRate: 0,
  mockNetworkDropRate: 0,
  mockAccessTokenTtlSec: 30,
  appLockAfterSec: 300,
  mockSignedUrlTtlSec: 300,
  mockWatermarkMs: 0,
  mockTransferConfirmSec: 120,
  mockScenario: 'default' as const,
};
