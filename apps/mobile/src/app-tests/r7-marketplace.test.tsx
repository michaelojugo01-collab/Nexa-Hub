import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useGuestCampus } from '@/features/campus/guest-campus';
import { useGuestStore } from '@/features/guest/guest-store';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

// Real sizes for lists: without them Jest draws every Home rail at once (React's update limit).
require('@shopify/flash-list/jestSetup');
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

describe('student marketplace (R7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useGuestCampus.setState({ campus: null });
    useFlagOverrides.setState({ overrides: { studentMarketplace: true, physicalProducts: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
    useGuestStore.getState().setBrowsing(false);
  });

  it('asks for a campus, saves the pick and shows the server’s sections', async () => {
    await signInAs(CHIDI);
    await openApp('/student-marketplace');
    await fireEvent.press(await screen.findByTestId('student-market-choose-action', {}, T));
    await fireEvent.changeText(await screen.findByTestId('campus-search-field', {}, T), 'unilag');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    await fireEvent.press(await screen.findByTestId('campus-all-cmp_unilag', {}, T));
    expect(await screen.findByTestId('student-section-from_your_campus', {}, T)).toBeTruthy();
    expect(screen.getByTestId('student-market-campus')).toHaveTextContent(/UNILAG/);
    expect((await api.getMyCampus()).campus?.id).toBe('cmp_unilag');
    // The badge is the server's words.
    expect(screen.getAllByText('UNILAG student').length).toBeGreaterThan(0);

    // See all: the server's filters, in the search route.
    await fireEvent.press(screen.getByTestId('student-section-from_your_campus-header-see-all'));
    expect(await screen.findByTestId('search-products-toolbar-chip-campus', {}, T)).toBeTruthy();
    await waitFor(
      () =>
        expect(screen.getByTestId('search-products-toolbar-chip-campus')).toHaveTextContent(
          /UNILAG only/,
        ),
      T,
    );
    // Stores can't be filtered by campus, so there is no Stores tab until there is a query.
    expect(screen.queryByTestId('search-tab-stores')).toBeNull();
  });

  it('a guest browses a campus without an account', async () => {
    useGuestStore.getState().setBrowsing(true);
    await openApp('/student-marketplace/campus');
    await fireEvent.press(await screen.findByTestId('campus-type-polytechnic', {}, T));
    await fireEvent.press(await screen.findByTestId('campus-all-cmp_yabatech', {}, T));
    await waitFor(() => expect(useGuestCampus.getState().campus?.id).toBe('cmp_yabatech'), T);
  });
});

describe('student marketplace flag off (R7)', () => {
  it('a link says it is not open yet', async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    await signInAs(CHIDI);
    await openApp('/student-marketplace');
    expect(await screen.findByTestId('campus-unavailable-state', {}, T)).toBeTruthy();
  });
});
