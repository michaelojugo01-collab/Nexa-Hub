import * as Clipboard from 'expo-clipboard';
import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking, Platform, Share } from 'react-native';

import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { useToastStore } from '@/stores/toast-store';
import { renderWithProviders } from '@/test/render';

import { ShareStoreSheet } from '../ShareStoreSheet';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-router', () => require('@/test/mock-router'));

describe('share sheet', () => {
  const store = { name: 'Adaeze Prints', slug: 'adaezeprints' };

  it('copies the link', async () => {
    await renderWithProviders(<ShareStoreSheet visible onClose={() => {}} store={store} />);
    expect(screen.getByTestId('share-copy')).toHaveTextContent(/nexahub\.app\/adaezeprints/);
    await fireEvent.press(screen.getByTestId('share-copy'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://nexahub.app/adaezeprints');
    expect(useToastStore.getState().current).toMatchObject({ message: 'Link copied' });
  });

  it('opens the OS share sheet with the link', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await renderWithProviders(<ShareStoreSheet visible onClose={() => {}} store={store} />);
    await fireEvent.press(screen.getByTestId('share-native'));
    const [content] = share.mock.calls[0]!;
    const text = JSON.stringify(content);
    expect(text).toContain('https://nexahub.app/adaezeprints');
    if (Platform.OS === 'ios')
      expect(content).toMatchObject({ url: 'https://nexahub.app/adaezeprints' });
    else
      expect(content).toMatchObject({
        message: expect.stringContaining('https://nexahub.app/adaezeprints'),
      });
  });

  it('shows a QR code of the link', async () => {
    await renderWithProviders(<ShareStoreSheet visible onClose={() => {}} store={store} />);
    expect(screen.getByLabelText('QR code for nexahub.app/adaezeprints')).toBeOnTheScreen();
    expect(screen.getByTestId('share-qr-image')).toBeOnTheScreen();
  });
});

describe('share sheet with vendorAnalytics (R6: tagged links by default)', () => {
  const store = { name: 'Kemi Threads', slug: 'kemithreads' };
  const product = { title: 'Ankara wrap dress', slug: 'ankara-wrap-dress' };

  beforeEach(() => {
    useFlagOverrides.setState({ overrides: { vendorAnalytics: true } });
    useAuthStore.setState({ user: null });
    jest.clearAllMocks();
  });
  afterEach(() => {
    useFlagOverrides.setState({ overrides: {} });
    useAuthStore.setState({ user: null });
  });

  it('copies a link tagged copy_link (no personal data in it)', async () => {
    await renderWithProviders(
      <ShareStoreSheet visible onClose={() => {}} store={store} product={product} />,
    );
    await fireEvent.press(screen.getByTestId('share-copy'));
    const link = (Clipboard.setStringAsync as jest.Mock).mock.calls[0]![0] as string;
    expect(link).toBe(
      'https://nexahub.app/kemithreads/ankara-wrap-dress?utm_source=copy_link&utm_medium=share&utm_campaign=product',
    );
  });

  it('each target carries its own tag', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithProviders(<ShareStoreSheet visible onClose={() => {}} store={store} />);
    await fireEvent.press(screen.getByTestId('share-target-whatsapp'));
    expect(decodeURIComponent(open.mock.calls[0]![0])).toContain(
      'https://nexahub.app/kemithreads?utm_source=whatsapp&utm_medium=share&utm_campaign=store',
    );
    await fireEvent.press(screen.getByTestId('share-target-x'));
    expect(decodeURIComponent(open.mock.calls[1]![0])).toContain('utm_source=x&');
    await fireEvent.press(screen.getByTestId('share-target-instagram'));
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(
      'https://nexahub.app/kemithreads?utm_source=instagram&utm_medium=share&utm_campaign=store',
    );
    open.mockRestore();
  });

  it('with the flag off: plain links and no target row', async () => {
    useFlagOverrides.setState({ overrides: {} });
    await renderWithProviders(<ShareStoreSheet visible onClose={() => {}} store={store} />);
    expect(screen.queryByTestId('share-targets')).toBeNull();
    await fireEvent.press(screen.getByTestId('share-copy'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://nexahub.app/kemithreads');
  });

  it('"Make a tracking link" shows only to the store’s owner and opens the create sheet', async () => {
    const onClose = jest.fn();
    const first = await renderWithProviders(
      <ShareStoreSheet visible onClose={onClose} store={store} product={product} />,
    );
    expect(screen.queryByTestId('share-make-tracking-link')).toBeNull();
    first.unmount();
    useAuthStore.setState({ user: { store: { slug: 'kemithreads' } } as never });
    await renderWithProviders(
      <ShareStoreSheet visible onClose={onClose} store={store} product={product} />,
    );
    await fireEvent.press(screen.getByTestId('share-make-tracking-link'));
    expect(onClose).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/seller/links',
      params: { create: '1', product: 'ankara-wrap-dress' },
    });
  });
});
