import * as DocumentPicker from 'expo-document-picker';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { seedServiceOrders } from '@nexa/mocks';

import { api, mockOrders, mockServer, mockServices } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.setTimeout(120_000);

const ADAEZE = '+2348031234567';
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

const pick = DocumentPicker.getDocumentAsync as jest.Mock;

describe('a seller’s service orders (R9)', () => {
  beforeEach(async () => {
    await start();
    await seed();
    await signInAs(ADAEZE);
  });
  afterEach(finish);

  it('tabs with the server’s counts, then the brief and the money in escrow', async () => {
    await openApp('/seller/services');
    expect(await screen.findByTestId('service-sales-row-ord_sv_working', {}, T)).toBeTruthy();
    for (const [tab, id] of [
      ['needs_requirements', 'ord_sv_brief'],
      ['delivered', 'ord_sv_delivered'],
      ['revisions', 'ord_sv_revision'],
      ['completed', 'ord_sv_released'],
    ] as const) {
      expect(screen.getByTestId(`service-sales-tab-${tab}`)).toHaveTextContent(/\(1\)/);
      await fireEvent.press(screen.getByTestId(`service-sales-tab-${tab}`));
      expect(await screen.findByTestId(`service-sales-row-${id}`, {}, T)).toBeTruthy();
    }
    await fireEvent.press(screen.getByTestId('service-sales-tab-disputed'));
    expect(await screen.findByTestId('service-sales-empty', {}, T)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('service-sales-tab-in_progress'));
    await fireEvent.press(await screen.findByTestId('service-sales-row-ord_sv_working', {}, T));
    expect(await screen.findByTestId('service-sale-answers', {}, T)).toHaveTextContent(
      /Junior accountant/,
    );
    expect(screen.getByTestId('service-sale-answers-0-file-0')).toHaveTextContent(
      /chidi-okafor-cv.pdf/,
    );
    // The seller sees what they receive: ₦15,000 less the fee.
    expect(screen.getByTestId('service-sale-money-amount')).toHaveTextContent('₦14,240');
    expect(screen.getByTestId('service-sale-money-label')).toHaveTextContent(/escrow/i);
  });

  it('delivers files and a link; bad links and empty messages are caught', async () => {
    pick.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: 'file:///picked/cv.pdf', name: 'cv.pdf', mimeType: 'application/pdf', size: 90_000 },
      ],
    });
    await openApp('/seller/services/ord_sv_working');
    await fireEvent.press(await screen.findByTestId('service-sale-deliver', {}, T));
    await elapse(700);
    expect(screen.getByTestId('service-deliver-money')).toHaveTextContent(/₦14,240/);
    await fireEvent.press(screen.getByTestId('service-deliver-send'));
    expect(await screen.findByTestId('service-deliver-notice', {}, T)).toHaveTextContent(/message/);

    await fireEvent.changeText(
      screen.getByTestId('service-deliver-message-field'),
      'Your new CV is attached.',
    );
    await fireEvent.press(screen.getByTestId('service-deliver-files-add'));
    expect(await screen.findByTestId('service-deliver-files-file-0', {}, T)).toHaveTextContent(
      /cv.pdf/,
    );
    await fireEvent.press(screen.getByTestId('service-deliver-add-link'));
    await fireEvent.changeText(screen.getByTestId('service-deliver-link-0-field'), 'drive.com/x');
    await fireEvent.press(screen.getByTestId('service-deliver-send'));
    await elapse(200);
    expect((await api.getServiceSale('ord_sv_working')).service.deliveries).toHaveLength(0);
    await fireEvent.changeText(
      screen.getByTestId('service-deliver-link-0-field'),
      'https://docs.google.com/document/d/abc',
    );
    await fireEvent.press(screen.getByTestId('service-deliver-send'));
    await elapse(700);
    await waitFor(
      () => expect(screen.getByTestId('service-sale-stage')).toHaveTextContent(/Delivered/),
      T,
    );
    const sale = await api.getServiceSale('ord_sv_working');
    expect(sale.service.deliveries[0]?.files.map((f) => f.fileName)).toEqual(['cv.pdf']);
    expect(sale.service.deliveries[0]?.links).toHaveLength(1);
    // Delivering pays nobody.
    expect(sale.service.money.state).toBe('in_escrow');
    expect(screen.queryByTestId('service-sale-deliver')).toBeNull();
  });

  it('Earnings shows “In escrow” apart from what can be paid out', async () => {
    await openApp('/seller/earnings');
    expect(await screen.findByTestId('earnings-escrow', {}, T)).toBeTruthy();
    expect(screen.getByTestId('earnings-escrow-card')).toHaveTextContent(/approves your work/);
  });
});
