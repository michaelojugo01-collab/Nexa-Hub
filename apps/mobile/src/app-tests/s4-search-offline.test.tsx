import { fireEvent, renderRouter, screen, waitFor, act } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

it('B-13: search opened offline for the first time says so, and Try again brings the categories', async () => {
  await resetAppState();
  await mockServer!.reset();
  queryClient.clear();
  await signInAs('+2348055550000');
  useMockControl.setState({ offline: true });
  await renderRouter('./src/app', { initialUrl: '/search' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  expect(await screen.findByTestId('search-start-error', {}, { timeout: 10_000 })).toBeTruthy();
  expect(screen.getByText('You’re offline')).toBeTruthy();
  useMockControl.setState({ offline: false });
  await fireEvent.press(screen.getByTestId('search-start-error-retry'));
  expect(
    await screen.findByTestId('search-popular-categories', {}, { timeout: 10_000 }),
  ).toBeTruthy();
  await act(async () => {});
});
