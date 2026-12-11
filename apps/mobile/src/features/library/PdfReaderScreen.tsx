import {
  isApiError,
  LibraryErrorCode,
  type ContentAccess,
  type LibraryItem,
} from '@nexa/api-contract';
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import type { PdfRef } from 'react-native-pdf';

import { Button, Input, Screen, Sheet, Text } from '@/components';
import { isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';
import { InfoButton } from '@/features/guidance/InfoButton';

import { AccessErrorState } from './AccessErrorState';
import { fetchToFile, readerDir, resolveSignedUrl, simulateTransfer } from './content';
import { downloadedFile, downloadOf, rememberWatermark } from './downloads';
import { ItemHeader } from './ItemHeader';
import { PdfView } from './PdfView';
import { flushProgressNow, recordProgress, startingProgress } from './progress';
import { ReportSheet } from './ReportSheet';
import { stopTiming } from './timing';
import {
  forgetContentAccess,
  isWatermarkPending,
  refreshContentAccess,
  useContentAccess,
} from './use-content-access';
import { useSecureScreen } from './use-secure-screen';
import { WatermarkOverlay } from './WatermarkOverlay';

/** A typical page-1 picture (JPEG), for the throttled-4G timing in mock mode. */
const FIRST_PAGE_BYTES = 60_000;

/**
 * Secure PDF reader. Opens at the last page read (this phone's or the server's, whichever is
 * newer). Online it always asks the server first (a refund blocks it at once); a downloaded
 * copy then opens from the phone, otherwise the file is fetched into a private reader folder
 * and deleted when the reader closes. Page 1 shows as a picture straight away while the rest
 * loads. FLAG_SECURE on Android; a gentle notice on iOS screenshots.
 */
export function PdfReaderScreen({ item }: { item: LibraryItem }) {
  useSecureScreen('nexa-reader');
  const { colors } = useTheme();
  const online = useOnline();
  const [downloaded] = useState(() => downloadedFile(item.id));
  const access = useContentAccess(item.id, { enabled: online || !downloaded });
  const [start] = useState(() => startingProgress(item.id, item.progress));
  const [page, setPage] = useState(start?.page ?? 1);
  const [pageCount, setPageCount] = useState(item.pageCount ?? start?.pageCount ?? 0);
  const [fileUri, setFileUri] = useState<string | null>(null);
  const [firstPageUri, setFirstPageUri] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const pdf = useRef<PdfRef>(null);
  const loading = useRef(false);

  // Offline (or the server can't be reached) with a downloaded copy: open it from the phone.
  const offlineCopy = !!downloaded && (!online || (access.isError && isOfflineError(access.error)));
  const ready: ContentAccess | undefined = access.data;

  useEffect(() => {
    if (ready) rememberWatermark(item.id, ready.watermark.label);
  }, [ready, item.id]);

  const localUri = downloaded && (offlineCopy || ready) ? downloaded.uri : null;
  const shownUri = localUri ?? fileUri;

  useEffect(() => {
    if (fileUri || localUri || loading.current) return;
    if (!ready?.url) return;
    loading.current = true;
    const session = new File(readerDir(), `${item.id}.pdf`);
    void (async () => {
      try {
        // Page 1 first, so there is something to read in well under a second.
        if (ready.firstPageUrl) {
          resolveSignedUrl(ready.firstPageUrl)
            .then(async (uri) => {
              await simulateTransfer(FIRST_PAGE_BYTES);
              setFirstPageUri((current) => current ?? uri);
            })
            .catch(() => undefined);
        }
        try {
          await fetchToFile(ready.url!, session, ready.sizeBytes ?? 0);
        } catch (error) {
          // The URL ran out between asking and fetching: get a fresh one quietly, once.
          if (!isApiError(error) || error.code !== LibraryErrorCode.SIGNED_URL_EXPIRED) throw error;
          const fresh = await refreshContentAccess(item.id);
          await fetchToFile(fresh.url!, session, fresh.sizeBytes ?? 0);
        }
        setFileUri(session.uri);
      } catch (error) {
        setLoadError(error);
      } finally {
        loading.current = false;
      }
    })();
  }, [ready, localUri, fileUri, item.id, attempt]);

  // Closing the reader: send progress now, forget the signed URL, delete the session copy.
  useEffect(
    () => () => {
      flushProgressNow(item.id);
      forgetContentAccess(item.id);
      try {
        const session = new File(readerDir(), `${item.id}.pdf`);
        if (session.exists) session.delete();
      } catch {
        // nothing to delete
      }
    },
    [item.id],
  );

  const preparing = !ready && isWatermarkPending(access.failureReason) && !offlineCopy;
  const blocked = !offlineCopy && !ready && access.isError && !isWatermarkPending(access.error);
  const label = ready?.watermark.label ?? downloadOf(item.id)?.watermarkLabel ?? null;

  let body;
  if (blocked || loadError) {
    body = (
      <AccessErrorState
        error={loadError ?? access.error}
        entitlementId={item.id}
        onRetry={() => {
          setLoadError(null);
          setAttempt((n) => n + 1);
          void access.refetch();
        }}
        retrying={access.isFetching}
        testID="reader-error"
      />
    );
  } else if (preparing) {
    body = (
      <View className="flex-1 items-center justify-center gap-3 p-6" testID="reader-preparing">
        <ActivityIndicator color={colors.text} />
        <Text className="text-center text-base font-display text-text">Preparing your copy…</Text>
        <Text className="text-center text-sm text-text-muted">
          We add your name to every page the first time you open it. This takes a few seconds.
        </Text>
      </View>
    );
  } else if (shownUri) {
    body = (
      <View className="flex-1">
        <PdfView
          ref={pdf}
          testID="reader-pdf"
          source={{ uri: shownUri, cache: false }}
          page={start?.page ?? 1}
          trustAllCerts={false}
          enableAnnotationRendering={false}
          enableDoubleTapZoom
          minScale={1}
          maxScale={4}
          onLoadComplete={(n) => {
            setPageCount(n);
            stopTiming('PDF reader ready');
          }}
          onPageChanged={(p, n) => {
            setPage(p);
            setPageCount(n);
            recordProgress(item.id, { page: p, pageCount: n });
          }}
          onError={() => setLoadError(new Error('pdf'))}
          style={{ flex: 1, backgroundColor: colors.surfaceMuted }}
        />
        <WatermarkOverlay label={label} />
      </View>
    );
  } else {
    body = (
      <View className="flex-1 items-center justify-center" testID="reader-loading">
        {firstPageUri ? (
          <View className="h-full w-full" testID="reader-first-page">
            <Image
              source={{ uri: firstPageUri }}
              contentFit="contain"
              className="flex-1"
              accessibilityLabel="Page 1"
              onDisplay={() => stopTiming('first page')}
            />
            <WatermarkOverlay label={label} />
            <View className="absolute bottom-6 self-center rounded-full bg-surface px-5 py-2">
              <Text className="text-xs text-text-muted">Loading the rest…</Text>
            </View>
          </View>
        ) : (
          <ActivityIndicator color={colors.text} accessibilityLabel="Opening" />
        )}
      </View>
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="reader-screen">
      <ItemHeader
        title={item.product.title}
        onReport={() => setReportOpen(true)}
        right={
          <View className="flex-row items-center">
            {shownUri && pageCount ? (
              <Pressable
                onPress={() => setJumpOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`Page ${page} of ${pageCount}. Jump to page`}
                hitSlop={8}
                testID="reader-page-indicator"
                className="rounded-full bg-surface-muted px-3 py-1">
                <Text className="text-xs font-display text-text">
                  {page} / {pageCount}
                </Text>
              </Pressable>
            ) : null}
            <InfoButton explainer="watermark" testID="reader-watermark-info" />
          </View>
        }
        testID="reader-header"
      />
      {body}
      <JumpToPage
        visible={jumpOpen}
        pageCount={pageCount}
        onClose={() => setJumpOpen(false)}
        onJump={(n) => {
          pdf.current?.setPage(n);
          setJumpOpen(false);
        }}
      />
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        productId={item.product.id}
        entitlementId={item.id}
        existing={item.report}
      />
    </Screen>
  );
}

function JumpToPage({
  visible,
  pageCount,
  onClose,
  onJump,
}: {
  visible: boolean;
  pageCount: number;
  onClose: () => void;
  onJump: (page: number) => void;
}) {
  const [value, setValue] = useState('');
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= pageCount;
  return (
    <Sheet visible={visible} onClose={onClose} title="Go to page" testID="reader-jump">
      <View className="gap-3 pb-2">
        <Input
          label={`Page (1 to ${pageCount})`}
          value={value}
          onChangeText={(t) => setValue(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
          autoFocus
          error={value && !valid ? `Enter a page from 1 to ${pageCount}.` : undefined}
          testID="reader-jump-field"
        />
        <Button
          label="Go"
          disabled={!valid}
          onPress={() => {
            onJump(n);
            setValue('');
          }}
          testID="reader-jump-go"
        />
      </View>
    </Sheet>
  );
}
