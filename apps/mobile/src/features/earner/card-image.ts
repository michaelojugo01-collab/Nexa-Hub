import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { CardShape } from './EarnerCardArt';
import { CARD_SIZE } from './card-size';
import { copy } from './copy';

/** The part of react-native-svg's Svg instance we use. */
export type SvgRef = {
  toDataURL: (
    callback: (base64: string) => void,
    options?: { width: number; height: number },
  ) => void;
};

export type CardResult = 'done' | 'no_access' | 'unavailable';

/** Draws the card at full size on the phone and writes it as a PNG in the cache. */
async function writePng(svg: SvgRef, shape: CardShape): Promise<string> {
  const base64 = await new Promise<string>((resolve) => svg.toDataURL(resolve, CARD_SIZE[shape]));
  const file = new File(Paths.cache, `nexa-earner-card-${shape}.png`);
  if (file.exists) file.delete();
  file.create();
  await file.write(base64, { encoding: 'base64' });
  return file.uri;
}

/** The phone's share sheet: WhatsApp (status), Instagram (stories), and the rest. */
export async function shareCard(svg: SvgRef, shape: CardShape): Promise<CardResult> {
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(await writePng(svg, shape), {
    mimeType: 'image/png',
    UTI: 'public.png',
    dialogTitle: copy.card.title,
  });
  return 'done';
}

/** Save to Photos, asking only to add pictures. Loaded when needed: an app
 * build from before this library was added fails here with a message, not at start-up. */
export async function saveCard(svg: SvgRef, shape: CardShape): Promise<CardResult> {
  const { Asset, requestPermissionsAsync } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- only when saving
    require('expo-media-library') as typeof import('expo-media-library');
  const { granted } = await requestPermissionsAsync(true);
  if (!granted) return 'no_access';
  await Asset.create(await writePng(svg, shape));
  return 'done';
}
