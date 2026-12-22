import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import * as Sharing from 'expo-sharing';
import Svg from 'react-native-svg';

import { mockEarner } from '@/lib/api/client';
import {
  allText,
  AMAKA,
  amaka,
  elapse,
  openApp,
  resetEarnerTest,
  T,
  turnOn,
} from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
const mockCreate = jest.fn(async (_uri: string) => ({}));
const mockAsk = jest.fn(async (_writeOnly: boolean) => ({ granted: true }));
jest.mock('expo-media-library', () => ({
  Asset: { create: (uri: string) => mockCreate(uri) },
  requestPermissionsAsync: (w: boolean) => mockAsk(w),
}));
jest.setTimeout(90_000);

/** Every string drawn inside the picture. */
const drawn = () => allText(screen.toJSON());

describe('Earner card (R12)', () => {
  const toDataURL = jest.fn((cb: (b: string) => void, _size?: unknown) => cb('aGVsbG8='));
  beforeEach(async () => {
    await resetEarnerTest();
    toDataURL.mockClear();
    mockCreate.mockClear();
    Object.defineProperty(Svg.prototype, 'toDataURL', {
      configurable: true,
      get: () => toDataURL,
      set: () => undefined, // the class sets its own per instance
    });
  });
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('starts with every figure off; only what is switched on is drawn; story and square', async () => {
    turnOn();
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 12_345_600);
    await openApp('/seller/earner/card');
    await screen.findByTestId('earner-card-preview', {}, T);
    for (const key of ['total_sales', 'month_sales', 'sales_count']) {
      // Android's native switch calls it `on`.
      const { value, on } = screen.getByTestId(`earner-card-${key}`).props;
      expect(value ?? on).toBe(false);
    }
    expect(drawn()).toContain('SILVER');
    expect(drawn()).not.toMatch(/123,456/);

    await fireEvent(screen.getByTestId('earner-card-sales_count'), 'valueChange', true);
    await elapse(200);
    await waitFor(() => expect(drawn()).toContain('COMPLETED SALES'));
    expect(drawn()).not.toMatch(/123,456/);

    await fireEvent(screen.getByTestId('earner-card-total_sales'), 'valueChange', true);
    await waitFor(() => expect(drawn()).toMatch(/₦123,456/));
    await fireEvent(screen.getByTestId('earner-card-total_sales'), 'valueChange', false);
    await waitFor(() => expect(drawn()).not.toMatch(/123,456/));

    await fireEvent.press(screen.getByTestId('earner-card-share'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    expect(toDataURL.mock.calls[0]![1]).toEqual({ width: 1080, height: 1920 });

    await fireEvent.press(screen.getByTestId('earner-card-shape-square'));
    await elapse(300);
    await fireEvent.press(screen.getByTestId('earner-card-save'));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0]![0]).toMatch(/square\.png$/);
    // Asked only to add pictures, never to read the library.
    expect(mockAsk).toHaveBeenCalledWith(true);
  });

  it('no level yet: says when the card will be ready', async () => {
    turnOn();
    await signInAs(AMAKA);
    await openApp('/seller/earner/card');
    expect(await screen.findByTestId('earner-card-not-yet', {}, T)).toBeOnTheScreen();
    expect(screen.queryByTestId('earner-card-share')).toBeNull();
  });
});
