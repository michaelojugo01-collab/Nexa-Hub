import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(async () => ({
    granted: false,
    canAskAgain: true,
    status: 'undetermined',
  })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: false })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  launchImageLibraryAsync: jest.fn(async () => {
    const { __fs } = jest.requireMock('expo-file-system');
    __fs.set('file:///picked/tote.jpg', new Uint8Array(200_000));
    return {
      canceled: false,
      assets: [
        {
          uri: 'file:///picked/tote.jpg',
          width: 3000,
          height: 4000,
          fileName: 'tote.jpg',
          fileSize: 2_000_000,
          type: 'image',
          mimeType: 'image/jpeg',
        },
      ],
    };
  }),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      const ctx: { resize: jest.Mock; renderAsync: () => Promise<unknown> } = {
        resize: jest.fn((): unknown => ctx),
        renderAsync: async () => ({
          saveAsync: async () => {
            const { __fs } = jest.requireMock('expo-file-system');
            __fs.set('file:///cache/small.jpg', new Uint8Array(250_000));
            return { uri: 'file:///cache/small.jpg', width: 1200, height: 1600 };
          },
        }),
      };
      return ctx;
    },
  },
}));
jest.setTimeout(120_000);

const ADAEZE = '+2348031234567';
const T = { timeout: 15_000 };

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

describe('physical listing editor (R4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('flag off: the physical draft does not open', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p05');
    expect(await screen.findByTestId('editor-error', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('physical-editor')).toBeNull();
  });

  it('photos → details (with the server’s suggestion) → delivery defaults → publish', async () => {
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p05');
    expect(await screen.findByTestId('physical-editor', {}, T)).toBeTruthy();
    expect(screen.getByTestId('physical-step-label')).toHaveTextContent(/Photos/);

    // No photo yet: Next explains.
    await fireEvent.press(screen.getByTestId('physical-next'));
    await elapse(100);
    expect(await screen.findByTestId('physical-notice', {}, T)).toHaveTextContent(
      /at least one photo/,
    );

    // Choose a photo: shrunk, uploaded, attached by the server.
    await fireEvent.press(screen.getByTestId('photo-grid-choose'));
    for (let i = 0; i < 40 && !screen.queryByTestId('photo-grid-photo-0'); i++) await elapse(250);
    expect(screen.getByTestId('photo-grid-photo-0')).toBeTruthy();
    expect(screen.getByTestId('photo-grid-photo-0-cover')).toBeTruthy();
    expect(screen.getByTestId('photo-grid-count')).toHaveTextContent('1 of 5');

    await fireEvent.press(screen.getByTestId('physical-next'));
    await elapse(100);
    expect(await screen.findByTestId('physical-details', {}, T)).toBeTruthy();
    expect(await screen.findByTestId('physical-not-allowed', {}, T)).toHaveTextContent(
      /Not allowed on Nexa/,
    );

    // The suggestion comes from the server; the seller chooses to use it.
    await fireEvent.press(screen.getByTestId('suggest-button'));
    expect(await screen.findByTestId('suggest-card', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('suggest-use'));
    expect(screen.queryByTestId('suggest-card')).toBeNull();

    await fireEvent.changeText(
      screen.getByTestId('physical-title-field'),
      'Beaded necklace, handmade',
    );
    await fireEvent.press(screen.getByTestId('physical-category-arts-crafts'));
    await fireEvent.changeText(screen.getByTestId('physical-price-field'), '7500');
    await fireEvent.changeText(screen.getByTestId('physical-stock-field'), '6');
    await fireEvent.press(screen.getByTestId('physical-next'));
    await elapse(100);

    // Delivery: Adaeze's usual options, from the server.
    expect(await screen.findByTestId('delivery-fields-defaults', {}, T)).toHaveTextContent(/Lagos/);
    await fireEvent.press(screen.getByTestId('delivery-fields-size-small'));
    await fireEvent.press(screen.getByTestId('physical-next'));
    await elapse(100);

    expect(await screen.findByTestId('physical-publish-step', {}, T)).toBeTruthy();
    expect(screen.getByTestId('physical-summary-title')).toHaveTextContent(
      'Beaded necklace, handmade',
    );
    expect(screen.getByTestId('physical-summary-price')).toHaveTextContent('₦7,500');
    expect(screen.getByTestId('physical-summary-stock')).toHaveTextContent(/In stock/);
    expect(screen.getByTestId('summary-delivery')).toHaveTextContent(/₦2,500/);
    expect(screen.getByTestId('physical-orders-later')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('physical-publish'));
    await waitFor(async () => {
      const saved = await api.getOwnProduct('prd_p05');
      expect(saved.state).toBe('live');
      expect(saved.physical?.stock).toBe(6);
      expect(saved.physical?.sizeClass).toBe('small');
    }, T);
  });
});
