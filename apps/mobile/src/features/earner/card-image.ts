import { sharePng, writePng, type SvgRef } from '@/lib/share';

import type { CardShape } from './EarnerCardArt';
import { CARD_SIZE } from './card-size';
import { copy } from './copy';

export type CardResult = 'done' | 'no_access' | 'unavailable';

const fileName = (shape: CardShape) => `nexa-earner-card-${shape}.png`;

/** The phone's share sheet: WhatsApp (status), Instagram (stories), and the rest. */
export async function shareCard(svg: SvgRef, shape: CardShape): Promise<CardResult> {
  const shared = await sharePng(svg, {
    fileName: fileName(shape),
    title: copy.card.title,
    size: CARD_SIZE[shape],
  });
  return shared ? 'done' : 'unavailable';
}

/** Save to Photos, asking only to add pictures. Loaded when needed: an app
 * build from before this library was added fails here with a message, not at start-up. */
export async function saveCard(svg: SvgRef, shape: CardShape): Promise<CardResult> {
  const { Asset, requestPermissionsAsync } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- only when saving
    require('expo-media-library') as typeof import('expo-media-library');
  const { granted } = await requestPermissionsAsync(true);
  if (!granted) return 'no_access';
  await Asset.create(await writePng(svg, fileName(shape), CARD_SIZE[shape]));
  return 'done';
}
