import { readFileSync } from 'fs';
import path from 'path';

/**
 * Audit R-01: the stores refuse an app whose permission text leaves out what it is used for. A new
 * file that opens the camera or the photo library goes here, and in the text in app.json.
 */
const app = JSON.parse(readFileSync(path.join(__dirname, '../../app.json'), 'utf8')) as {
  expo: { plugins: (string | [string, Record<string, string>])[] };
};
const picker = app.expo.plugins.find(
  (p): p is [string, Record<string, string>] => p[0] === 'expo-image-picker',
)![1];

it('the camera text names both uses', () => {
  for (const use of ['products', 'ID', 'proof of address'])
    expect(picker.cameraPermission).toContain(use);
});

it('the photos text names every use', () => {
  for (const use of [
    'profile',
    'store',
    'products',
    'messages',
    'channel posts',
    'problem reports',
    'campaign',
  ])
    expect(picker.photosPermission).toContain(use);
});
