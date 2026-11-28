import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ContentKind, LibraryItem, LibraryProgress, ReportReason } from '@nexa/api-contract';
import type { ComponentProps } from 'react';

/** Words and icons for the library. Product types are never named here (they come as data). */

export const kindIcon: Record<ContentKind, ComponentProps<typeof Ionicons>['name']> = {
  pdf: 'document-text-outline',
  video: 'play-circle-outline',
  audio: 'headset-outline',
  image: 'image-outline',
  file: 'folder-outline',
  link: 'link-outline',
};

export const kindAction: Record<ContentKind, string> = {
  pdf: 'Read',
  video: 'Watch',
  audio: 'Listen',
  image: 'View',
  file: 'Open',
  link: 'Get link',
};

const dateFmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** "Page 12 of 80", "18 min left", "Finished" or null. */
export function progressWords(
  progress: Pick<LibraryProgress, 'page' | 'pageCount' | 'positionSec' | 'durationSec'> | null,
): string | null {
  if (!progress) return null;
  if (progress.page) {
    if (progress.pageCount && progress.page >= progress.pageCount) return 'Finished';
    return progress.pageCount
      ? `Page ${progress.page} of ${progress.pageCount}`
      : `Page ${progress.page}`;
  }
  if (progress.positionSec != null && progress.durationSec) {
    const left = Math.max(0, progress.durationSec - progress.positionSec);
    if (left < 1) return 'Finished';
    if (left < 60) return `${Math.ceil(left)} s left`;
    const min = Math.round(left / 60);
    return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min left` : `${min} min left`;
  }
  return null;
}

/** "Expires 1 Mar 2027", "Expired 1 Nov 2026", "Refunded" or null. */
export function statusWords(item: Pick<LibraryItem, 'status' | 'expiresAt'>): string | null {
  if (item.status === 'revoked') return 'Refunded';
  if (item.status === 'expired')
    return item.expiresAt ? `Expired ${dateFmt(item.expiresAt)}` : 'Expired';
  return item.expiresAt ? `Expires ${dateFmt(item.expiresAt)}` : null;
}

/** "2 of 3 downloads left". */
export function downloadsLeftWords(downloads: LibraryItem['downloads']) {
  if (!downloads) return null;
  const left = Math.max(0, downloads.limit - downloads.used);
  return left === 0 ? 'No downloads left' : `${left} of ${downloads.limit} downloads left`;
}

export const reportReasons: { key: ReportReason; label: string }[] = [
  { key: 'not_as_described', label: 'Doesn’t match the description' },
  { key: 'broken', label: 'Won’t open or is broken' },
  { key: 'copied', label: 'Copied or stolen work' },
  { key: 'offensive', label: 'Offensive or illegal' },
  { key: 'other', label: 'Something else' },
];

export const reportStatusWords = {
  received: 'Report received. We’ll look into it.',
  reviewing: 'We’re looking into your report.',
  resolved: 'Your report was resolved.',
} as const;
