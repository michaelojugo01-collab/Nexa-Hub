import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockPhysicalOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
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

async function press(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(300);
}

describe('store WhatsApp number (R5 Part B)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    for (const key of ['physicalProducts', 'physicalOrders', 'whatsappOrderMessages'] as const) {
      useFlagOverrides.getState().setOverride(key, true);
    }
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('adds a number, refuses a wrong code, verifies, and buyers then see the WhatsApp link', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/whatsapp');
    expect(await screen.findByTestId('store-whatsapp-enter', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('store-whatsapp-phone-field'), '12345678901');
    await press('store-whatsapp-send');
    expect(await screen.findByText('Enter a Nigerian mobile number.', {}, T)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('store-whatsapp-phone-field'), '0803 123 4567');
    await press('store-whatsapp-send');
    expect(await screen.findByTestId('store-whatsapp-verify', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('store-whatsapp-code'), '000000');
    await press('store-whatsapp-confirm');
    expect(await screen.findByTestId('store-whatsapp-problem', {}, T)).toHaveTextContent(
      /isn’t right/,
    );
    // Not verified yet: buyers see no WhatsApp link.
    expect(mockPhysicalOrders!.storeWhatsappOf('adaezeprints')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('store-whatsapp-code'), '123456');
    await press('store-whatsapp-confirm');
    expect(await screen.findByTestId('store-whatsapp-verified', {}, T)).toBeTruthy();
    expect(screen.getByTestId('store-whatsapp-number')).toHaveTextContent(/4567/);
    expect(mockPhysicalOrders!.storeWhatsappOf('adaezeprints')).toBe('+2348031234567');

    await press('store-whatsapp-remove');
    expect(await screen.findByTestId('store-whatsapp-enter', {}, T)).toBeTruthy();
    expect(mockPhysicalOrders!.storeWhatsappOf('adaezeprints')).toBeNull();
  });
});
