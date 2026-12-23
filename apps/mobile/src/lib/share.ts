import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Linking, Platform, Share } from 'react-native';

/** Every way something leaves the app through the phone: a link, WhatsApp, or a picture. */

/** The part of react-native-svg's Svg instance we use (QR codes and cards). */
export type SvgRef = {
  toDataURL: (
    callback: (base64: string) => void,
    options?: { width: number; height: number },
  ) => void;
};

/**
 * The phone's share sheet. iOS shows `url` as a rich link next to `iosMessage`; Android only
 * reads `message`, which must contain the link.
 */
export async function shareLink(share: {
  url: string;
  message: string;
  iosMessage?: string;
  title?: string;
}) {
  await Share.share(
    Platform.select({
      ios: { message: share.iosMessage ?? share.message, url: share.url },
      default: { message: share.message },
    }),
    share.title ? { dialogTitle: share.title } : undefined,
  );
}

/** Opens WhatsApp with the message ready to send. */
export async function shareOnWhatsapp(message: string) {
  await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
}

/**
 * Writes a drawing as `nexa-{name}.png` in the cache and returns its address. The name's shape is
 * fixed here so that signing out always deletes it (lib/auth/local-files.ts).
 */
export async function writePng(
  svg: SvgRef,
  name: string,
  size?: { width: number; height: number },
): Promise<string> {
  const base64 = await new Promise<string>((resolve) => svg.toDataURL(resolve, size));
  const file = new File(Paths.cache, `nexa-${name}.png`);
  if (file.exists) file.delete();
  file.create();
  await file.write(base64, { encoding: 'base64' });
  return file.uri;
}

/** Shares a drawing as a picture. False: this device can't share files. */
export async function sharePng(
  svg: SvgRef,
  options: { name: string; title: string; size?: { width: number; height: number } },
): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(await writePng(svg, options.name, options.size), {
    mimeType: 'image/png',
    UTI: 'public.png',
    dialogTitle: options.title,
  });
  return true;
}
