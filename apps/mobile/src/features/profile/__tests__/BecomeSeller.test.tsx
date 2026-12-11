import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { BecomeSellerSheet } from '../BecomeSellerSheet';
import { ProfileScreen } from '../ProfileScreen';
import { StoreTabScreen } from '../StoreTabScreen';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));

const mockBecame = jest.fn();

describe('Become a seller', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  it('upgrades a buyer and updates Profile and the Store tab without signing out', async () => {
    const session = await signInAs('+2348055550000'); // returning buyer
    await renderWithProviders(
      <>
        <ProfileScreen />
        <StoreTabScreen />
        {/* The fast path opens this sheet after "What will you sell first?". */}
        <BecomeSellerSheet visible onClose={() => {}} onBecameSeller={mockBecame} />
      </>,
      { queryClient },
    );

    expect(await screen.findByTestId('profile-role-buyer')).toBeOnTheScreen();
    expect(screen.getByTestId('store-buyer-state')).toBeOnTheScreen();

    // Profile → Start selling opens the fast path (onboarding Phase 3).
    fireEvent.press(screen.getByTestId('profile-seller-row'));
    expect(router.push).toHaveBeenCalledWith('/seller/launch');
    // F13: both boxes start unticked; the button waits for both.
    await screen.findByTestId('become-seller-tick-seller_agreement');
    expect(screen.getByTestId('become-seller-confirm')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('become-seller-tick-seller_agreement'));
    expect(screen.getByTestId('become-seller-confirm')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('become-seller-tick-prohibited_items'));
    await fireEvent.press(screen.getByTestId('become-seller-confirm'));

    expect(await screen.findByTestId('profile-role-seller')).toBeOnTheScreen();
    expect(mockBecame).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('store-setup-intro')).toBeOnTheScreen();
    expect(screen.queryByTestId('store-buyer-state')).not.toBeOnTheScreen();

    // Same session: no re-login, tokens untouched, role came from the server response.
    const state = useAuthStore.getState();
    expect(state.status).toBe('signedIn');
    expect(state.accessToken).toBe(session.accessToken);
    expect(state.user?.roles).toEqual(['buyer', 'seller']);
    // F13: the versions shown were sent and recorded.
    const mine = await api.listMyLegalAcceptances();
    expect(mine.data.map((a) => `${a.documentId}@${a.version}`)).toEqual(
      expect.arrayContaining(['seller_agreement@1', 'prohibited_items@1']),
    );
  });
});
