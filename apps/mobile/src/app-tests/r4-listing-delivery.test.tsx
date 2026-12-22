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

const AMAKA = '+2348077770000';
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

describe('physical listing delivery (R4)', () => {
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

  it('a seller with no usual options adds pickup and saves them for next time', async () => {
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    await signInAs(AMAKA);
    const draft = await api.createProduct({ typeCode: 'H1', title: 'Wig, bone straight' });
    await openApp(`/seller/products/${draft.id}?step=delivery`);
    expect(await screen.findByTestId('delivery-fields-no-defaults', {}, T)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('delivery-fields-option-0-choose-areas'));
    await screen.findByTestId('delivery-fields-option-0-area-sheet', {}, T);
    await elapse(600);
    await fireEvent.changeText(
      screen.getByTestId('delivery-fields-option-0-area-sheet-search-field'),
      'lag',
    );
    await fireEvent.press(screen.getByTestId('delivery-fields-option-0-area-sheet-lagos'));
    await fireEvent.press(screen.getByTestId('delivery-fields-option-0-area-sheet-done'));
    await elapse(600);
    expect(screen.getByTestId('delivery-fields-option-0-areas')).toHaveTextContent('Lagos');
    await fireEvent.changeText(
      screen.getByTestId('delivery-fields-option-0-note-field'),
      'Yaba, after 4pm',
    );
    await fireEvent(screen.getByTestId('delivery-fields-save-defaults'), 'valueChange', true);
    await fireEvent.press(screen.getByTestId('delivery-fields-size-medium'));
    await fireEvent.press(screen.getByTestId('physical-next'));
    await elapse(100);

    expect(await screen.findByTestId('physical-publish-step', {}, T)).toBeTruthy();
    const defaults = await api.getDeliveryDefaults();
    expect(defaults.options).toHaveLength(1);
    expect(defaults.options[0]).toMatchObject({ kind: 'pickup', areas: ['lagos'], fee: null });
    const saved = await api.getOwnProduct(draft.id);
    expect(saved.physical?.delivery.useStoreDefaults).toBe(true);
    expect(saved.physical?.sizeClass).toBe('medium');

    // Publishing without a photo: the server says what's missing and the editor goes there.
    await fireEvent.press(screen.getByTestId('physical-publish'));
    expect(await screen.findByTestId('physical-notice', {}, T)).toHaveTextContent(/.+/);
  });
});
