import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking, Platform, Share } from 'react-native';

import { sharePng } from '@/lib/share';
import { useToastStore } from '@/stores/toast-store';
import { renderWithProviders } from '@/test/render';

import { ShareKit } from '../ShareKit';

/** Audit T-03: the server's link and words leave the app unchanged. */
jest.mock('@/lib/share', () => ({ ...jest.requireActual('@/lib/share'), sharePng: jest.fn() }));

const LINK = 'https://nexahub.app/?ref=ADAEZE';
const MESSAGE = `Sell with me on Nexa Hub: ${LINK}`;
const show = () => renderWithProviders(<ShareKit code="ADAEZE" link={LINK} message={MESSAGE} />);
const toasts = () => JSON.stringify(useToastStore.getState());

afterEach(async () => {
  await act(async () => {});
  jest.restoreAllMocks();
});

it('WhatsApp opens with the server’s message', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await show();
  await fireEvent.press(screen.getByTestId('share-kit-whatsapp'));
  expect(open).toHaveBeenCalledWith(`https://wa.me/?text=${encodeURIComponent(MESSAGE)}`);
});

it('without WhatsApp the phone’s share options open instead', async () => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no app'));
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await show();
  await fireEvent.press(screen.getByTestId('share-kit-whatsapp'));
  await waitFor(() => expect(share).toHaveBeenCalled());
  const sent = share.mock.calls[0]![0] as { message: string; url?: string };
  expect(sent.message).toBe(MESSAGE);
  expect(sent.url).toBe(Platform.OS === 'ios' ? LINK : undefined);
});

it('the pictures are named by the code, and a phone that can’t share files says so', async () => {
  jest.mocked(sharePng).mockResolvedValue(false);
  await show();
  await fireEvent.press(screen.getByTestId('share-kit-card-share'));
  await waitFor(() => expect(toasts()).toContain('Couldn’t open sharing'));
  expect(jest.mocked(sharePng).mock.calls[0]![1]).toMatchObject({ name: 'adaeze-card' });
  expect(screen.getByTestId('share-kit-card').props.accessibilityLabel).toContain('ADAEZE');
});
