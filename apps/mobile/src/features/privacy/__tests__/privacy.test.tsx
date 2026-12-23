import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';

import { DataExportScreen } from '@/features/account/DataExportScreen';
import { DeleteAccountScreen } from '@/features/account/DeleteAccountScreen';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { ConsentsScreen } from '../ConsentsScreen';
import { DeletionBanner } from '../DeletionBanner';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000'; // seller, no sales: nothing blocks deletion

/** A Switch's state: `value` on iOS, `on` on Android's host switch. */
const isOn = (el: { props: { value?: boolean; on?: boolean } }) => el.props.value ?? el.props.on;

/** Moves the mock server's clock (it reads Date.now). */
function advanceClock(ms: number) {
  const real = Date.now.bind(Date);
  const spy = jest.spyOn(Date, 'now').mockImplementation(() => real() + ms);
  return () => spy.mockRestore();
}

describe('Privacy and data', () => {
  afterEach(() => useFlagOverrides.setState({ overrides: {} }));

  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  describe('consents', () => {
    it('are off by default and save the user’s choice on the server', async () => {
      // The personalisation choice shows only while the personal feed is on (U-10).
      useFlagOverrides.setState({ overrides: { forYouFeed: true } });
      await signInAs(CHIDI);
      await renderWithProviders(<ConsentsScreen />, { queryClient });
      const marketing = await screen.findByTestId('consent-marketing-switch');
      expect(isOn(marketing)).toBe(false);
      expect(isOn(screen.getByTestId('consent-personalisation-switch'))).toBe(false);

      await fireEvent(marketing, 'valueChange', true);
      await waitFor(() => expect(isOn(screen.getByTestId('consent-marketing-switch'))).toBe(true));
      const server = await api.getConsents();
      expect(server.data.find((c) => c.key === 'marketing')?.granted).toBe(true);
      expect(server.data.find((c) => c.key === 'personalisation')?.granted).toBe(false);
      expect(await screen.findByTestId('consent-marketing-updated')).toBeOnTheScreen();
    });

    it('shows the offline state with retry', async () => {
      await signInAs(CHIDI);
      const { useMockControl } =
        require('@/mocks/mock-control') as typeof import('@/mocks/mock-control');
      useMockControl.setState({ offline: true });
      await renderWithProviders(<ConsentsScreen />, { queryClient });
      expect(await screen.findByTestId('consents-error', {}, { timeout: 8000 })).toBeOnTheScreen();
      useMockControl.setState({ offline: false });
      await fireEvent.press(screen.getByTestId('consents-error-retry'));
      expect(await screen.findByTestId('consent-marketing')).toBeOnTheScreen();
    });
  });

  describe('data export', () => {
    it('goes pending → ready (download and share) → expired, as the server says', async () => {
      await signInAs(CHIDI);
      await renderWithProviders(<DataExportScreen />, { queryClient });
      await fireEvent.press(await screen.findByTestId('export-request'));
      expect(await screen.findByTestId('export-pending')).toBeOnTheScreen();

      let restore = advanceClock(6_000);
      await queryClient.invalidateQueries({ queryKey: queryKeys.dataExport });
      expect(await screen.findByTestId('export-ready')).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('export-download'));
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
      const [uri, options] = (Sharing.shareAsync as jest.Mock).mock.calls.at(-1)!;
      expect(options).toMatchObject({ mimeType: 'application/json' });
      // The copy is deleted after the share sheet: nothing stays on the phone.
      const { __fs } = jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> };
      expect(__fs.has(uri)).toBe(false);
      restore();

      restore = advanceClock(6_000 + 16 * 60_000);
      await queryClient.invalidateQueries({ queryKey: queryKeys.dataExport });
      expect(await screen.findByTestId('export-expired')).toBeOnTheScreen();
      expect(screen.queryByTestId('export-download')).not.toBeOnTheScreen();
      expect(screen.getByTestId('export-request')).toBeOnTheScreen();
      restore();
    });
  });

  describe('account deletion', () => {
    it('lists the server’s blockers and does not let a blocked user continue', async () => {
      await signInAs(ADAEZE);
      await renderWithProviders(<DeleteAccountScreen />, { queryClient });
      expect(await screen.findByTestId('delete-blockers')).toBeOnTheScreen();
      expect(screen.getByTestId('delete-blocker-unpaid_earnings')).toBeOnTheScreen();
      expect(screen.queryByTestId('delete-continue')).not.toBeOnTheScreen();
      const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
      await fireEvent.press(screen.getByTestId('delete-blocker-unpaid_earnings-go'));
      expect(router.push).toHaveBeenCalledWith('/seller/earnings');
    });

    it('needs DELETE and the OTP step-up, then signs out; Home offers Cancel deletion', async () => {
      await signInAs(AMAKA);
      const view = await renderWithProviders(<DeleteAccountScreen />, { queryClient });
      expect(await screen.findByTestId('delete-waiting')).toHaveTextContent(/30 days/);
      expect(screen.getByTestId('delete-kept')).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('delete-continue'));
      expect(screen.getByTestId('delete-confirm')).toBeDisabled();
      await fireEvent.changeText(screen.getByTestId('delete-input'), 'DELETE');
      await fireEvent.press(screen.getByTestId('delete-confirm'));

      const otp = await screen.findByTestId('delete-otp-input');
      await fireEvent.changeText(otp, '123456');
      await waitFor(() => expect(useAuthStore.getState().status).toBe('signedOut'));
      expect(useAuthStore.getState().lastSignOutReason).toBe('deleted');
      await view.unmount();

      // Signing in again doesn't cancel: the banner does.
      await signInAs(AMAKA);
      expect(useAuthStore.getState().user?.deletesAt).toBeTruthy();
      await renderWithProviders(<DeletionBanner />, { queryClient });
      expect(await screen.findByTestId('deletion-banner-text')).toHaveTextContent(
        /will be deleted on/,
      );
      await fireEvent.press(screen.getByTestId('deletion-banner-cancel'));
      await waitFor(() => expect(screen.queryByTestId('deletion-banner')).not.toBeOnTheScreen());
      expect((await api.getDeletion()).scheduled).toBeNull();
    });

    it('shows nothing on Home for an account that is not being deleted', async () => {
      await signInAs(CHIDI);
      await renderWithProviders(<DeletionBanner />, { queryClient });
      expect(screen.queryByTestId('deletion-banner')).not.toBeOnTheScreen();
    });
  });
});
