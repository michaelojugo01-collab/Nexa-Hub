import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { ImageCropper } from '../ImageCropper';

/** Audit T-03. The sums are in crop-math.test.ts; this is what leaves the screen. */
const open = async (aspect: number) => {
  const onDone = jest.fn();
  const onCancel = jest.fn();
  await renderWithProviders(
    <ImageCropper
      visible
      image={{ uri: 'file:///photo.jpg', width: 1200, height: 800 }}
      aspect={aspect}
      title="Crop"
      onCancel={onCancel}
      onDone={onDone}
    />,
  );
  return { onDone, onCancel };
};

it('without a touch, uses the middle of the photo in the frame’s shape', async () => {
  const { onDone } = await open(1);
  await fireEvent.press(screen.getByTestId('image-cropper-done'));
  expect(onDone).toHaveBeenCalledWith({ originX: 200, originY: 0, width: 800, height: 800 });
});

it('cuts a wide banner', async () => {
  const { onDone } = await open(3);
  await fireEvent.press(screen.getByTestId('image-cropper-reset'));
  await fireEvent.press(screen.getByTestId('image-cropper-done'));
  expect(onDone).toHaveBeenCalledWith({ originX: 0, originY: 200, width: 1200, height: 400 });
});

it('Cancel uses nothing', async () => {
  const { onDone, onCancel } = await open(1);
  await fireEvent.press(screen.getByTestId('image-cropper-cancel'));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
});
