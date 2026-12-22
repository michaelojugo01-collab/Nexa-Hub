import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const T = { timeout: 10_000 };

describe('a campus service for buyers (R7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { studentMarketplace: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('shows packages, "Booking opens soon" and Follow, and never a way to pay', async () => {
    await signInAs('+2348055550000');
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    // Even a "buy" link opens no buy sheet.
    await act(async () =>
      appRouter.push('/product/temistudyhub/economics-tutoring-100-and-200-level?buy=1'),
    );
    expect(await screen.findByTestId('service-view-booking', {}, T)).toHaveTextContent(
      /Booking opens soon/,
    );
    expect(screen.getByTestId('service-view-chosen-price')).toHaveTextContent('₦3,000');
    await fireEvent.press(screen.getByText('Exam prep'));
    expect(screen.getByTestId('service-view-chosen-price')).toHaveTextContent('₦10,000');
    expect(screen.getByTestId('service-view-student')).toBeTruthy();
    expect(screen.queryByTestId('service-view-order')).toBeNull();
    expect(screen.queryByTestId('service-buy-summary')).toBeNull();
    expect(screen.queryByText(/whatsapp/i)).toBeNull();

    const follow = await screen.findByLabelText(/^Follow /, {}, T);
    await waitFor(() => expect(follow).toBeEnabled());
    await fireEvent.press(follow);
    await screen.findByLabelText(/^Unfollow /, {}, T);
    await waitFor(async () => expect((await api.getStore('temistudyhub')).isFollowing).toBe(true));
  });
});
