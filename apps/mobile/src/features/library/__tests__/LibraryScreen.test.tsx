import { ApiError } from '@nexa/api-contract';
import { fireEvent, screen } from '@testing-library/react-native';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { useDownloadStore } from '../downloads';
import { LibraryScreen } from '../LibraryScreen';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));
let mockOnline = true;
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));

describe('LibraryScreen states', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    mockOnline = true;
    useFlagOverrides.setState({ overrides: {} });
    useDownloadStore.setState({ entries: {}, loaded: true });
    jest.restoreAllMocks();
    await signInAs('+2348055550000');
  });

  it('shows skeletons while loading', async () => {
    jest.spyOn(api, 'listLibrary').mockImplementation(() => new Promise(() => {}));
    await renderWithProviders(<LibraryScreen />, { queryClient });
    expect(screen.getByTestId('library-loading')).toBeOnTheScreen();
  });

  it('shows the items', async () => {
    await renderWithProviders(<LibraryScreen />, { queryClient });
    expect(await screen.findByTestId('library-row-ent_c01')).toBeOnTheScreen();
  });

  it('is empty for a new buyer, with a Discover button', async () => {
    jest.spyOn(api, 'listLibrary').mockResolvedValue({ data: [], nextCursor: null });
    await renderWithProviders(<LibraryScreen />, { queryClient });
    expect(await screen.findByText('Things you buy show up here')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('library-empty-action'));
    const { router } = jest.requireMock('expo-router') as { router: { navigate: jest.Mock } };
    expect(router.navigate).toHaveBeenCalledWith('/discover');
  });

  it('shows the server’s error with retry', async () => {
    jest
      .spyOn(api, 'listLibrary')
      .mockRejectedValue(new ApiError(500, { code: 'INTERNAL_ERROR', message: 'Down' }));
    await renderWithProviders(<LibraryScreen />, { queryClient });
    expect(await screen.findByTestId('library-error', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.getByTestId('library-error-retry')).toBeOnTheScreen();
  });

  it('offline with nothing downloaded: says so', async () => {
    mockOnline = false;
    await renderWithProviders(<LibraryScreen />, { queryClient });
    expect(await screen.findByTestId('library-offline')).toBeOnTheScreen();
  });

  it('shows Subscriptions and Services tabs only behind their flags, with empty states', async () => {
    await renderWithProviders(<LibraryScreen />, { queryClient });
    expect(screen.queryByTestId('library-tab-subscriptions')).toBeNull();
    useFlagOverrides.getState().setOverride('memberships', true);
    useFlagOverrides.getState().setOverride('servicesTab', true);
    // R3: the tab lists the fan's memberships (Chidi has two), or says none yet.
    await fireEvent.press(await screen.findByTestId('library-tab-subscriptions'));
    expect(await screen.findByTestId('subscription-row-sub_fx_chidi_ad')).toBeOnTheScreen();
    jest.spyOn(api, 'listMySubscriptions').mockResolvedValue({ data: [], nextCursor: null });
    queryClient.clear();
    await fireEvent.press(screen.getByTestId('library-tab-products'));
    await fireEvent.press(screen.getByTestId('library-tab-subscriptions'));
    expect(await screen.findByTestId('library-empty-subscriptions')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('library-tab-services'));
    expect(await screen.findByTestId('library-empty-services')).toBeOnTheScreen();
  });
});
