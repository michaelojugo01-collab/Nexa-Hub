import { seedPhysicalOrders } from '@nexa/mocks';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

// The photo picker and image shrinking are native: stand-ins.
const mockPick = jest.fn();
const mockPrepare = jest.fn();
jest.mock('@/features/stores/images/pick-image', () => ({
  pickImage: (...args: unknown[]) => mockPick(...args),
}));
jest.mock('@/features/stores/images/prepare-image', () => ({
  outputSize: {},
  prepareImage: (...args: unknown[]) => mockPrepare(...args),
}));

const CHIDI = '+2348055550000';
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

async function press(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(300);
}

async function openSheet(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(700);
}

describe('buyer returns (R5 Part B)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    useFlagOverrides.getState().setOverride('physicalOrders', true);
    await seedPhysicalOrders({
      auth: mockServer!,
      orders: mockOrders!,
      physicalOrders: mockPhysicalOrders!,
    });
    mockPick.mockReset().mockResolvedValue({
      status: 'picked',
      image: { uri: 'file:///cache/photo.jpg', width: 1200, height: 900 },
    });
    mockPrepare.mockReset().mockResolvedValue({
      uri: 'file:///cache/return.jpg',
      width: 1200,
      height: 900,
      sizeBytes: 200_000,
      contentType: 'image/jpeg',
    });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('asks for a return with a photo, then asks Nexa after the seller declines', async () => {
    // The seller's token, for answering the return server side later on.
    const seller = `Bearer ${(await signInAs(ADAEZE)).accessToken}`;
    await signInAs(CHIDI);
    await openApp('/orders/ord_px_delivered');
    expect(await screen.findByTestId('physical-order-return-window', {}, T)).toHaveTextContent(
      /until/,
    );
    await press('physical-order-return-it');
    expect(await screen.findByTestId('return-request', {}, T)).toBeTruthy();

    // Nothing chosen: the screen says what's missing, nothing is sent.
    await press('return-request-send');
    expect(await screen.findByTestId('return-request-problem', {}, T)).toHaveTextContent(
      /Choose what’s wrong/,
    );
    await press('return-reason-damaged');
    await press('return-request-send');
    expect(screen.getByTestId('return-request-problem')).toHaveTextContent(/at least one photo/);
    await press('return-photos-add');
    expect(await screen.findByTestId('return-photos-item-0-done', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('return-note-field'), 'The hem is torn.');
    await press('return-request-send');

    // Back on the order: the return, the server's status, no "Return it" any more.
    const card = await screen.findByTestId('physical-order-return', {}, T);
    expect(card).toHaveTextContent(/Waiting for the seller/);
    expect(screen.getByTestId('physical-order-return-reason')).toHaveTextContent('Damaged');
    expect(screen.queryByTestId('physical-order-return-it')).toBeNull();
    expect(screen.getByTestId('physical-order-stage')).toHaveTextContent(/Return/);

    // The seller declines (server side), the buyer sees the reason and asks Nexa.
    await mockPhysicalOrders!.actOnReturn(seller, 'ord_px_delivered', 'decline', {
      reason: 'The photos show the item as sent.',
    });
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    expect(await screen.findByTestId('physical-order-return-declined', {}, T)).toHaveTextContent(
      /as sent/,
    );
    await openSheet('physical-order-ask-nexa');
    await fireEvent.changeText(
      screen.getByTestId('physical-order-escalate-note-field'),
      'The tear is clear in photo 1.',
    );
    await press('physical-order-escalate-yes');
    await waitFor(
      () =>
        expect(screen.getByTestId('physical-order-return-status')).toHaveTextContent(
          /Nexa is deciding/,
        ),
      T,
    );
    expect(screen.queryByTestId('physical-order-ask-nexa')).toBeNull();
  });
});
