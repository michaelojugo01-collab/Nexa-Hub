import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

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

describe('inventory (R4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('physicalProducts', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('lists the server’s rows and counts, filters, and adds stock with a reason', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/inventory');
    expect(await screen.findByTestId('inventory-row-prd_p06', {}, T)).toBeTruthy();
    expect(screen.getByTestId('inventory-filter-out')).toHaveTextContent(/Out \(2\)/);
    expect(screen.getByTestId('inventory-row-prd_p06')).toHaveTextContent(/Not published/);

    await fireEvent.press(screen.getByTestId('inventory-filter-out'));
    expect(await screen.findByTestId('inventory-row-prd_p04', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('inventory-row-prd_p01')).toBeNull();

    await fireEvent.press(screen.getByTestId('inventory-filter-all'));
    await fireEvent.press(await screen.findByTestId('inventory-row-prd_p03', {}, T));
    expect(await screen.findByTestId('stock-count', {}, T)).toHaveTextContent('2 in stock');
    expect(screen.getByTestId('stock-status')).toHaveTextContent(/Low stock/);

    await fireEvent.press(screen.getByTestId('stock-adjust'));
    await screen.findByTestId('adjust-sheet', {}, T);
    await elapse(600);
    expect(screen.getByTestId('adjust-sheet-expected')).toHaveTextContent('Now: 2');
    await fireEvent.changeText(screen.getByTestId('adjust-sheet-quantity-field'), '5');
    await fireEvent.press(screen.getByTestId('adjust-sheet-save'));
    await elapse(100);

    await waitFor(
      () => expect(screen.getByTestId('stock-count')).toHaveTextContent('7 in stock'),
      T,
    );
    expect(screen.getByTestId('stock-status')).toHaveTextContent(/In stock/);
    expect(await screen.findByTestId('stock-history', {}, T)).toHaveTextContent(/\+5/);
    expect(screen.getByTestId('stock-history')).toHaveTextContent(/New stock/);
  });

  it('stock moved while editing: the server refuses, the sheet shows the new count, saving again works', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/inventory/prd_p03');
    expect(await screen.findByTestId('stock-count', {}, T)).toHaveTextContent('2 in stock');
    await fireEvent.press(screen.getByTestId('stock-adjust'));
    await screen.findByTestId('adjust-sheet', {}, T);
    await elapse(600);

    // Another device adds one.
    await api.adjustStock(
      'prd_p03',
      { mode: 'delta', quantity: 1, reason: 'returned', expectedStock: 2 },
      'other-device-key-0001',
    );

    await fireEvent.press(screen.getByTestId('adjust-sheet-mode-remove'));
    await fireEvent.changeText(screen.getByTestId('adjust-sheet-quantity-field'), '1');
    await fireEvent.press(screen.getByTestId('adjust-sheet-reason-sold_elsewhere'));
    await fireEvent.press(screen.getByTestId('adjust-sheet-save'));
    expect(await screen.findByTestId('adjust-sheet-notice', {}, T)).toHaveTextContent(
      /changed while you were editing/,
    );
    expect(screen.getByTestId('adjust-sheet-expected')).toHaveTextContent('Now: 3');

    await fireEvent.press(screen.getByTestId('adjust-sheet-save'));
    await elapse(100);
    await waitFor(async () => {
      const page = await api.listInventory();
      expect(page.data.find((i) => i.id === 'prd_p03')?.stock).toBe(2);
    }, T);
  });
});
