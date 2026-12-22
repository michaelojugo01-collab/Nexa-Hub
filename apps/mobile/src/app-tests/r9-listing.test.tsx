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
    __fs.set('file:///picked/logo.jpg', new Uint8Array(200_000));
    return {
      canceled: false,
      assets: [
        {
          uri: 'file:///picked/logo.jpg',
          width: 3000,
          height: 4000,
          fileName: 'logo.jpg',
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

const RECEIVES = '₦14,240'; // the server's: ₦15,000 less 5% + ₦10

describe('service listing editor (R9)', () => {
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

  it('flag off: services can’t be picked or opened', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/products/new');
    expect(await screen.findByTestId('type-A1', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('type-S1')).toBeNull();
    await act(async () => appRouter.push('/seller/services'));
    expect(await screen.findByTestId('service-sales-unavailable', {}, T)).toBeTruthy();
  });

  it('type → basics → gallery → packages → questions → preview → publish', async () => {
    useFlagOverrides.getState().setOverride('services', true);
    await signInAs(ADAEZE);
    await openApp('/seller/products/new?q=service');
    await fireEvent.press(await screen.findByTestId('type-S1', {}, T));
    expect(await screen.findByTestId('service-editor', {}, T)).toBeTruthy();
    expect(await screen.findByTestId('service-category-writing-services', {}, T)).toBeTruthy();
    // Ongoing work waits for retainers (its own flag).
    expect(screen.queryByTestId('service-format-ongoing')).toBeNull();

    // Nothing filled in: Next explains.
    await fireEvent.changeText(screen.getByTestId('service-title-field'), '');
    await fireEvent.press(screen.getByTestId('service-next'));
    expect(await screen.findByTestId('service-notice', {}, T)).toHaveTextContent(/Add a title/);

    await fireEvent.changeText(screen.getByTestId('service-title-field'), 'CV rewrite in a day');
    await fireEvent.changeText(
      screen.getByTestId('service-description-field'),
      'I rewrite your CV so recruiters read it.',
    );
    await fireEvent.press(screen.getByTestId('service-category-writing-services'));
    await fireEvent.press(screen.getByTestId('service-next'));
    await elapse(100);

    // Gallery: at least one picture, scanned by the server before it is added.
    expect(await screen.findByTestId('service-gallery', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('service-next'));
    await elapse(100);
    expect(await screen.findByTestId('service-notice', {}, T)).toHaveTextContent(/one picture/);
    await fireEvent.press(screen.getByTestId('service-gallery-choose'));
    for (let i = 0; i < 60 && !screen.queryByTestId('service-gallery-photo-0'); i++) {
      await elapse(250);
    }
    expect(screen.getByTestId('service-gallery-photo-0-cover')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('service-next'));
    await elapse(100);

    // Packages: a price below the minimum is caught, then the server says what they receive.
    expect(await screen.findByTestId('packages', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('packages-price-field'), '50');
    expect(screen.getByTestId('packages-price')).toHaveTextContent(/minimum price is ₦100/);
    await fireEvent.press(screen.getByTestId('service-next'));
    expect(await screen.findByTestId('service-notice', {}, T)).toHaveTextContent(/each package/);
    await fireEvent.changeText(screen.getByTestId('packages-price-field'), '15000');
    await fireEvent.changeText(screen.getByTestId('packages-days-field'), '2');
    await fireEvent.press(screen.getByTestId('packages-revisions-2'));
    await fireEvent.changeText(
      screen.getByTestId('packages-includes-field'),
      'CV rewrite\nWord and PDF files',
    );
    expect(screen.queryByTestId('packages-receive')).toBeNull();
    await elapse(2_500);
    expect(await screen.findByTestId('packages-receive', {}, T)).toHaveTextContent(RECEIVES);
    // A second package.
    await fireEvent.press(screen.getByTestId('packages-add'));
    expect(screen.getByTestId('packages-name-field').props.value).toBe('Standard');
    await fireEvent.changeText(screen.getByTestId('packages-price-field'), '25000');
    await fireEvent.press(screen.getByTestId('service-next'));
    await elapse(200);

    // Questions for the buyer.
    expect(await screen.findByTestId('questions', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('questions-add-file'));
    await fireEvent.changeText(screen.getByTestId('questions-0-prompt-field'), 'Your current CV');
    await fireEvent.press(screen.getByTestId('questions-add-choice'));
    await fireEvent.press(screen.getByTestId('service-next'));
    expect(await screen.findByTestId('service-notice', {}, T)).toHaveTextContent(/each question/);
    await fireEvent.changeText(screen.getByTestId('questions-1-prompt-field'), 'Level');
    await fireEvent.changeText(screen.getByTestId('questions-1-option-0-field'), 'Entry');
    await fireEvent.changeText(screen.getByTestId('questions-1-option-1-field'), 'Senior');
    await fireEvent.press(screen.getByTestId('questions-1-up'));
    await fireEvent.press(screen.getByTestId('service-next'));
    await elapse(200);

    expect(await screen.findByTestId('service-publish-step', {}, T)).toBeTruthy();
    expect(screen.getByTestId('service-summary-title')).toHaveTextContent('CV rewrite in a day');
    expect(screen.getByTestId('service-summary-packages')).toHaveTextContent(/₦15,000/);
    expect(screen.getByTestId('service-summary-questions')).toHaveTextContent(
      /Level.*Your current CV/s,
    );

    // Preview: exactly what buyers see, without a working Order button.
    await fireEvent.press(screen.getByTestId('service-preview-open'));
    expect(await screen.findByTestId('service-preview-view', {}, T)).toBeTruthy();
    expect(screen.getByTestId('service-preview-view-chosen-price')).toHaveTextContent('₦15,000');
    expect(screen.getByTestId('service-preview-view-order')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('service-preview-close'));

    await fireEvent.press(screen.getByTestId('service-publish'));
    await waitFor(() => expect(appRouter.canGoBack()).toBeDefined());
    await waitFor(async () => {
      const mine = await api.listMyProducts({ state: 'live' });
      const saved = mine.data.find((p) => p.title === 'CV rewrite in a day');
      expect(saved?.service?.packages.map((p) => p.price.amountKobo)).toEqual([
        1_500_000, 2_500_000,
      ]);
      expect(saved?.service?.packages[0]).toMatchObject({ deliveryDays: 2, revisions: 2 });
      expect(saved?.service?.requirements.map((q) => q.prompt)).toEqual([
        'Level',
        'Your current CV',
      ]);
    }, T);
  });
});
