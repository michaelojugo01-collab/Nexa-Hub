import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { seedServiceOrders } from '@nexa/mocks';

import { api, mockEarnings, mockOrders, mockServer, mockServices } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

const seed = () =>
  seedServiceOrders({ auth: mockServer!, orders: mockOrders!, services: mockServices! });

async function start() {
  await resetAppState();
  await mockServer!.reset();
  queryClient.clear();
  useFlagOverrides.setState({ overrides: {} });
  useFlagOverrides.getState().setOverride('services', true);
}

async function finish() {
  await act(async () => {});
  useFlagOverrides.setState({ overrides: {} });
}

const HOUR = 3_600_000;

const PAGE = '/product/bimpestitches/knotless-braids';

/** R9 Part B: booking on campus, and Library → Services. */
describe('campus services and the Library (R9)', () => {
  beforeEach(start);
  afterEach(finish);

  it('services off: “Booking opens soon”, and nothing can be ordered', async () => {
    useFlagOverrides.setState({ overrides: { studentMarketplace: true } });
    await signInAs(CHIDI);
    await openApp(PAGE);
    expect(await screen.findByTestId('service-view-booking', {}, T)).toHaveTextContent(
      /Booking opens soon/,
    );
    // Follow takes the Book button's place (R7-5), and the seller's badge shows.
    expect(screen.getByTestId('service-follow')).toBeTruthy();
    expect(screen.queryByTestId('service-view-order')).toBeNull();
    expect(screen.getByTestId('service-view-student')).toHaveTextContent(/UI student/);
  });

  it('services on: Book, with tips for meeting safely', async () => {
    useFlagOverrides.getState().setOverride('studentMarketplace', true);
    await signInAs(CHIDI);
    await openApp(PAGE);
    const button = await screen.findByTestId('service-view-order', {}, T);
    expect(button).toHaveTextContent(/^Book$/);
    expect(screen.getByTestId('service-view-safety')).toHaveTextContent(/Tell a friend/);
    await fireEvent.press(button);
    await elapse(700);
    expect(screen.getByTestId('service-buy-summary')).toBeTruthy();
  });

  it('Library → Services: active and past orders, with the delivered files', async () => {
    await seed();
    await signInAs(CHIDI);
    await openApp('/library');
    await fireEvent.press(await screen.findByTestId('library-tab-services', {}, T));
    expect(await screen.findByTestId('library-service-ord_sv_delivered', {}, T)).toBeTruthy();
    expect(screen.getByTestId('library-service-ord_sv_delivered-file-0')).toBeTruthy();
    expect(screen.queryByTestId('library-service-ord_sv_released')).toBeNull();
    await fireEvent.press(screen.getByTestId('library-services-past'));
    expect(await screen.findByTestId('library-service-ord_sv_released', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('library-service-ord_sv_released-open'));
    expect(await screen.findByTestId('service-order-stage', {}, T)).toHaveTextContent(/Completed/);
  });
});
