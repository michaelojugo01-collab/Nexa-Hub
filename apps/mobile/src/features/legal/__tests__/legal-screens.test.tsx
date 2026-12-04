import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { api, mockCompliance, mockServer, publicApi } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { useSignInStore } from '@/stores/sign-in-store';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { AcceptTermsScreen } from '../AcceptTermsScreen';
import { LegalDocumentView } from '../LegalDocumentView';
import { LegalScreen } from '../LegalScreen';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));
jest.setTimeout(30_000);

const NEW_PHONE = '+2348091113333';

async function pendingSignUp() {
  const challenge = await publicApi.requestOtp({ phone: NEW_PHONE, channel: 'sms' });
  useSignInStore.getState().setChallenge({ kind: 'phone', phone: NEW_PHONE }, challenge);
  const e = await publicApi
    .verifyOtp({
      challengeId: challenge.challengeId,
      code: '123456',
      deviceId: await secureStorage.getDeviceId(),
    })
    .catch((x: { code: string; details: { documents: never[] } }) => x);
  expect((e as { code: string }).code).toBe('ACCEPTANCE_REQUIRED');
  useSignInStore.getState().setPendingAcceptance({
    code: '123456',
    documents: (e as never as { details: { documents: never[] } }).details.documents,
  });
}

describe('legal screens (F13)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useSignInStore.getState().reset();
  });

  it('the reader shows the server’s text, version and the DRAFT banner', async () => {
    await renderWithProviders(<LegalDocumentView id="privacy" />, { queryClient });
    expect(await screen.findByTestId('legal-document-version')).toHaveTextContent(
      'Version 1 · effective 1 Dec 2026',
    );
    expect(screen.getByTestId('legal-document-draft')).toHaveTextContent(
      /^DRAFT, pending legal review/,
    );
    expect(
      screen.getByText(/^PLACEHOLDER\. This is not the real privacy policy/),
    ).toBeOnTheScreen();
  });

  it('the reader offline: the offline state with retry', async () => {
    useMockControl.setState({ offline: true });
    await renderWithProviders(<LegalDocumentView id="terms" />, { queryClient });
    expect(
      await screen.findByTestId('legal-document-error', {}, { timeout: 8000 }),
    ).toBeOnTheScreen();
  });

  it('sign-up: unticked until ticked, then sends the versions shown and records them', async () => {
    await pendingSignUp();
    await renderWithProviders(<AcceptTermsScreen />, { queryClient });
    expect(await screen.findByTestId('accept-terms-read-terms')).toBeOnTheScreen();
    expect(screen.getByTestId('accept-terms-continue')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('accept-terms-tick'));
    await fireEvent.press(screen.getByTestId('accept-terms-continue'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    const mine = await api.listMyLegalAcceptances();
    expect(mine.data.map((a) => [a.documentId, a.version]).sort()).toEqual([
      ['privacy', 1],
      ['terms', 1],
    ]);
    expect(mine.data[0]!.device).toBeTruthy();
  });

  it('sign-up: a new version published meanwhile is shown, and the box unticks', async () => {
    await pendingSignUp();
    await renderWithProviders(<AcceptTermsScreen />, { queryClient });
    await fireEvent.press(await screen.findByTestId('accept-terms-tick'));
    await mockCompliance!.publishNewVersion(['terms']);
    await fireEvent.press(screen.getByTestId('accept-terms-continue'));
    expect(await screen.findByTestId('accept-terms-error')).toBeOnTheScreen();
    expect(screen.getByTestId('accept-terms-read-terms')).toHaveTextContent(/version 2/);
    expect(screen.getByTestId('accept-terms-continue')).toBeDisabled();
    expect(useAuthStore.getState().status).toBe('signedOut');
  });

  it('Profile → Legal lists what this user accepted', async () => {
    await signInAs('+2348031234567');
    await renderWithProviders(<LegalScreen />, { queryClient });
    expect(await screen.findByTestId('legal-list-seller_agreement')).toHaveTextContent(
      /You accepted version 1/,
    );
    expect(screen.getByTestId('legal-list-terms-draft')).toBeOnTheScreen();
  });
});
