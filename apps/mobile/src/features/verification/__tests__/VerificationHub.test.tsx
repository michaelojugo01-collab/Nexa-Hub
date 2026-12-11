import { fireEvent, screen } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { DocumentsScreen } from '../DocumentsScreen';
import { VerificationHubScreen } from '../VerificationHubScreen';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));
jest.setTimeout(60_000);

jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(async () => ({
    granted: false,
    canAskAgain: true,
    status: 'undetermined',
  })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: false })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));

const ADAEZE = '+2348031234567'; // Tier 1
const TUNDE = '+2348066660000'; // Tier 0

describe('Verification hub', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  it('shows a Tier 0 seller the server’s tier, limit and progress, with Tier 2 locked', async () => {
    await signInAs(TUNDE);
    const server = await api.getVerification();
    await renderWithProviders(<VerificationHubScreen />, { queryClient });
    expect(await screen.findByTestId('verification-tier-name')).toHaveTextContent(server.tierName, {
      exact: false,
    });
    expect(screen.getByTestId('verification-allows')).toHaveTextContent(server.allows, {
      exact: false,
    });
    // The bar is drawn from progressPercent exactly as sent.
    expect(screen.getByTestId('verification-progress').props.accessibilityValue.now).toBe(
      server.limit!.progressPercent,
    );
    expect(screen.getByTestId('verification-progress-fill')).toHaveStyle({
      width: `${server.limit!.progressPercent}%`,
    });
    expect(screen.getByTestId('verification-tier1-status')).toHaveTextContent('Not started');
    expect(screen.getByTestId('verification-tier2-body')).toHaveTextContent(
      'Verify your BVN or NIN first.',
    );
    expect(screen.queryByTestId('verification-tier2-action')).not.toBeOnTheScreen();
    expect(screen.getByTestId('verification-next')).toHaveTextContent(server.nextTier!.unlocks, {
      exact: false,
    });

    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
    await fireEvent.press(screen.getByTestId('verification-tier1-action'));
    expect(router.push).toHaveBeenCalledWith('/seller/verification/tier1');
  });

  it('shows a Tier 1 seller the masked number and the way to Tier 2', async () => {
    await signInAs(ADAEZE);
    await renderWithProviders(<VerificationHubScreen />, { queryClient });
    expect(await screen.findByTestId('verification-tier-name')).toHaveTextContent(/^Tier 1/);
    expect(screen.getByTestId('verification-tier1-status')).toHaveTextContent('Verified');
    expect(screen.getByTestId('verification-tier1-body')).toHaveTextContent(/•/);
    expect(screen.getByTestId('verification-liveness')).toBeOnTheScreen();
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
    await fireEvent.press(screen.getByTestId('verification-tier2-action'));
    expect(router.push).toHaveBeenCalledWith('/seller/verification/documents');
  });

  it('shows the error state with retry when offline', async () => {
    await signInAs(ADAEZE);
    const { useMockControl } =
      require('@/mocks/mock-control') as typeof import('@/mocks/mock-control');
    useMockControl.setState({ offline: true });
    await renderWithProviders(<VerificationHubScreen />, { queryClient });
    expect(
      await screen.findByTestId('verification-error', {}, { timeout: 8000 }),
    ).toBeOnTheScreen();
    useMockControl.setState({ offline: false });
    await fireEvent.press(screen.getByTestId('verification-error-retry'));
    expect(await screen.findByTestId('verification-tier')).toBeOnTheScreen();
  }, 15_000);
});

describe('Tier 2 documents', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  const pickFile = (name: string, mimeType: string, size = 120_000) => {
    const { getDocumentAsync } = jest.requireMock('expo-document-picker') as {
      getDocumentAsync: jest.Mock;
    };
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: `file:///cache/${name}`, name, mimeType, size }],
    });
  };

  it('is locked until Tier 1', async () => {
    await signInAs(TUNDE);
    await renderWithProviders(<DocumentsScreen />, { queryClient });
    expect(await screen.findByTestId('documents-locked')).toBeOnTheScreen();
  });

  /** Tunde passes Tier 1 first (Adaeze's documents are already with a reviewer). */
  async function tier1Seller() {
    await signInAs(TUNDE);
    await api.startTier1Verification({
      idType: 'nin',
      number: '22200000001',
      dateOfBirth: '1990-01-01',
    });
  }

  it('shows Adaeze that her documents are with the team, with no way to change them', async () => {
    await signInAs(ADAEZE);
    await renderWithProviders(<DocumentsScreen />, { queryClient });
    expect(await screen.findByTestId('documents-in-review')).toBeOnTheScreen();
    expect(screen.queryByTestId('documents-submit')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('document-government_id-file-pick')).not.toBeOnTheScreen();
  });

  it('uploads each document with the single-PUT pattern and sends them for review', async () => {
    await tier1Seller();
    await renderWithProviders(<DocumentsScreen />, { queryClient });
    await screen.findByTestId('document-government_id');

    // Sending early: the server says what's missing.
    await fireEvent.press(screen.getByTestId('documents-submit'));
    expect(await screen.findByTestId('documents-submit-error')).toHaveTextContent(
      /government ID and proof of address/,
    );

    pickFile('nin-slip.pdf', 'application/pdf');
    await fireEvent.press(screen.getByTestId('document-government_id-file-pick'));
    expect(await screen.findByTestId('document-government_id-file')).toHaveTextContent(
      'nin-slip.pdf',
    );
    expect(screen.getByTestId('document-government_id-status')).toHaveTextContent('Added');

    pickFile('bill.png', 'image/png');
    await fireEvent.press(screen.getByTestId('document-proof_of_address-file-pick'));
    expect(await screen.findByTestId('document-proof_of_address-file')).toHaveTextContent(
      'bill.png',
    );

    await fireEvent.press(screen.getByTestId('documents-submit'));
    expect(await screen.findByTestId('documents-in-review')).toBeOnTheScreen();
    expect(screen.getByTestId('document-government_id-status')).toHaveTextContent('With our team');
    expect(screen.queryByTestId('documents-submit')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('document-government_id-camera')).not.toBeOnTheScreen();
  });

  it('refuses a file type the server does not take, and explains a denied camera', async () => {
    await tier1Seller();
    await renderWithProviders(<DocumentsScreen />, { queryClient });
    await screen.findByTestId('document-government_id');
    pickFile('id.heic', 'image/heic');
    await fireEvent.press(screen.getByTestId('document-government_id-file-pick'));
    expect(await screen.findByTestId('document-government_id-error')).toHaveTextContent(
      /Use a photo \(JPEG or PNG\) or a PDF\./,
    );
    // Our card first; the OS prompt only after Continue.
    await fireEvent.press(screen.getByTestId('document-government_id-camera'));
    expect(
      await screen.findByTestId('document-government_id-camera-primer-body'),
    ).toHaveTextContent(/Your phone will ask next/);
    expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 600));
    await fireEvent.press(screen.getByTestId('document-government_id-camera-primer-continue'));
    expect(await screen.findByTestId('document-government_id-error')).toHaveTextContent(
      /Allow camera access in Settings/,
    );
    expect(ImagePicker.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('once the phone won’t ask again, points to Settings or a file instead', async () => {
    jest.mocked(ImagePicker.getCameraPermissionsAsync).mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    } as never);
    await tier1Seller();
    await renderWithProviders(<DocumentsScreen />, { queryClient });
    await screen.findByTestId('document-government_id');
    await fireEvent.press(screen.getByTestId('document-government_id-camera'));
    expect(
      await screen.findByTestId('document-government_id-camera-primer-settings'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('document-government_id-camera-primer-instead')).toBeOnTheScreen();
  });

  it('shows the server’s answer to a file that is too large', async () => {
    await tier1Seller();
    await renderWithProviders(<DocumentsScreen />, { queryClient });
    await screen.findByTestId('document-government_id');
    pickFile('huge.pdf', 'application/pdf', 11 * 1024 * 1024);
    await fireEvent.press(screen.getByTestId('document-government_id-file-pick'));
    expect(await screen.findByTestId('document-government_id-error')).toHaveTextContent(
      /Documents can be up to 10 MB\./,
    );
  });
});
