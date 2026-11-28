import { onlineManager } from '@tanstack/react-query';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { usePreventScreenCapture } from 'expo-screen-capture';

import { useProgressStore } from '@/features/library/progress';
import { useDownloadStore } from '@/features/library/downloads';
import { simulatePurchase } from '@/features/library/use-simulate-purchase';
import { api, mockLibrary, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { keychainValue, resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
// Online/offline for screens is controlled per test.
let mockOnline = true;
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';
const fs = () => (jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> }).__fs;
const pdf = () =>
  (jest.requireMock('react-native-pdf') as { __pdf: { props: Record<string, unknown> } }).__pdf;
const videoPlayers = () =>
  (jest.requireMock('expo-video') as { __players: Record<string, unknown>[] }).__players;
const config = () =>
  (jest.requireMock('@/lib/config') as { config: Record<string, unknown> }).config;

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

/** renderRouter turns on Jest's fake timers: move the clock (and run due timers). */
async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function goTo(url: string) {
  await act(async () => appRouter.push(url as never));
}

/** Turn a page in the (mock) PDF reader. */
async function turnTo(page: number) {
  await act(async () => (pdf().props.onPageChanged as (p: number, n: number) => void)(page, 12));
}

describe('buyer library (F5)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    fs().clear();
    mockOnline = true;
    onlineManager.setOnline(true);
    useProgressStore.setState({ entries: {}, loaded: false });
    useDownloadStore.setState({ entries: {}, loaded: false });
    config().mockWatermarkMs = 0;
    jest.restoreAllMocks();
    await signInAs(CHIDI);
  });

  afterEach(async () => {
    useMockControl.setState({ throttle4g: false });
    await act(async () => {});
  });

  it('lists every item with progress, downloads left, expiry and status', async () => {
    await openApp('/library');
    expect(await screen.findByTestId('library-row-ent_c01', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByTestId('library-row-ent_c01-progress')).toHaveTextContent('Page 5 of 12');
    expect(screen.getByTestId('library-row-ent_c01-download')).toHaveTextContent(
      '4 of 5 downloads left',
    );
    expect(screen.getByTestId('library-row-ent_c02-progress')).toHaveTextContent('6 s left');
    expect(screen.getByTestId('library-row-ent_c02-status')).toHaveTextContent(
      'Expires 1 Mar 2027',
    );
    expect(screen.getByTestId('library-row-ent_c05-download')).toHaveTextContent(
      '2 of 3 downloads left',
    );
    // Subscriptions and Services are off by default: no tabs at all.
    expect(screen.queryByTestId('library-tab-subscriptions')).toBeNull();
    // Search within the library.
    await fireEvent.changeText(screen.getByTestId('library-search'), 'jamb');
    await waitFor(() => expect(screen.queryByTestId('library-row-ent_c02')).toBeNull(), {
      timeout: 5_000,
    });
    expect(await screen.findByTestId('library-row-ent_c04', {}, { timeout: 5_000 })).toBeTruthy();
  });

  it('opens the reader at the last page with the watermark, FLAG_SECURE, and saves progress', async () => {
    await openApp('/library/ent_c01');
    expect(await screen.findByTestId('reader-pdf', {}, { timeout: 10_000 })).toBeTruthy();
    expect(pdf().props.page).toBe(5);
    expect(pdf().props.trustAllCerts).toBe(false);
    expect(usePreventScreenCapture).toHaveBeenCalledWith('nexa-reader');
    expect(screen.getByTestId('watermark').props.accessibilityLabel).toContain(
      'Chidi Nwosu · +234 805 *** 0000',
    );
    expect(screen.getByTestId('reader-page-indicator')).toHaveTextContent('5 / 12');

    await turnTo(8);
    expect(screen.getByTestId('reader-page-indicator')).toHaveTextContent('8 / 12');
    // Debounced: the server gets it about 1.5 s later.
    await waitFor(
      async () => expect((await mockLibrary!.entitlement('ent_c01'))!.progress!.page).toBe(8),
      { timeout: 5_000 },
    );
    // The session copy lives in the app's private cache and is deleted on close.
    expect([...fs().keys()].some((k) => k.startsWith('file:///cache/nexa-reader/ent_c01'))).toBe(
      true,
    );
    await act(async () => appRouter.back());
    await waitFor(() =>
      expect([...fs().keys()].some((k) => k.includes('nexa-reader/ent_c01'))).toBe(false),
    );
    // The signed URL is gone from memory too.
    expect(queryClient.getQueryData(queryKeys.libraryAccess('ent_c01'))).toBeUndefined();
  });

  it('queues progress offline, syncs on reconnect, and reopens at that page after a restart', async () => {
    const view = await openApp('/library/ent_c01');
    await screen.findByTestId('reader-pdf', {}, { timeout: 10_000 });

    // Go offline and keep reading.
    mockOnline = false;
    useMockControl.setState({ offline: true });
    await act(async () => onlineManager.setOnline(false));
    await turnTo(11);
    await elapse(2_000);
    expect((await mockLibrary!.entitlement('ent_c01'))!.progress!.page).toBe(5);
    expect(useProgressStore.getState().entries.ent_c01).toMatchObject({ page: 11, synced: false });
    // Kept on the phone (a file), not only in memory.
    const saved = new TextDecoder().decode(fs().get('file:///docs/nexa-library-progress-v1.json'));
    expect(JSON.parse(saved).ent_c01.page).toBe(11);

    // Back online: the queue is sent.
    mockOnline = true;
    useMockControl.setState({ offline: false });
    await act(async () => onlineManager.setOnline(true));
    await waitFor(
      async () => expect((await mockLibrary!.entitlement('ent_c01'))!.progress!.page).toBe(11),
      { timeout: 5_000 },
    );

    // "Restart": a fresh render with empty memory opens at page 11.
    view.unmount();
    queryClient.clear();
    useProgressStore.setState({ entries: {}, loaded: false });
    await openApp('/library/ent_c01');
    await screen.findByTestId('reader-pdf', {}, { timeout: 10_000 });
    expect(pdf().props.page).toBe(11);
  });

  it('renews an expired stream URL quietly and keeps playing', async () => {
    useMockControl.setState({ shortSignedUrls: true }); // URLs last 20 s
    const accessSpy = jest.spyOn(api, 'getLibraryAccess');
    await openApp('/library/ent_c02');
    expect(await screen.findByTestId('player-video', {}, { timeout: 10_000 })).toBeTruthy();
    const player = videoPlayers().at(-1)! as {
      play: jest.Mock;
      pause: jest.Mock;
      playing: boolean;
      currentTime: number;
      replaceCount: number;
    };
    await waitFor(() => expect(player.play).toHaveBeenCalled());
    expect(player.currentTime).toBe(4); // resumed from the saved position
    expect(usePreventScreenCapture).toHaveBeenCalledWith('nexa-player');
    const calls = accessSpy.mock.calls.length;

    // 25 s of playback: the 20 s URL runs out on the way. A fresh one is fetched quietly
    // (at ~80% of its life) and the player's next check moves over to it.
    await elapse(25_000);
    expect(accessSpy.mock.calls.length).toBeGreaterThan(calls);
    await elapse(200);
    expect(player.pause).not.toHaveBeenCalled();
    expect(player.playing).toBe(true);
    expect(player.replaceCount).toBe(1); // same bytes: no reload, no visible break
  });

  it('shows the device limit screen on a third device', async () => {
    await openApp('/library/ent_c06');
    expect(
      await screen.findByTestId('reader-error-device-limit', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reader-error-devices'));
    expect(
      await screen.findByTestId('devices-row-dev_fixture_tecno', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/Tecno Spark 20/);
    expect(screen.getByTestId('devices-row-dev_fixture_iphone')).toBeTruthy();
    // Removing one frees the place for this phone (proposed endpoint).
    await fireEvent.press(screen.getByTestId('devices-remove-dev_fixture_tecno'));
    await fireEvent.press(screen.getByTestId('devices-remove-confirm'));
    expect(await screen.findByTestId('devices-free', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByTestId('devices-cooldown')).toBeTruthy();
  });

  it('“Act as a new device” in Dev settings hits the limit on an item used twice', async () => {
    await api.getLibraryAccess('ent_c02'); // this phone
    useMockControl.setState({ actAsNewDevice: true });
    await api.getLibraryAccess('ent_c02'); // the Dev "other device": second place, allowed
    useMockControl.setState({ actAsNewDevice: false });
    // A third device is refused.
    const third = await mockLibrary!.access(
      `Bearer ${useAuthStore.getState().accessToken}`,
      'ent_c02',
      'dev_third',
    );
    expect((third.body as { code: string }).code).toBe('DEVICE_LIMIT_REACHED');
  });

  it('enforces the download limit and keeps downloads in private storage', async () => {
    await openApp('/library/ent_c05');
    await fireEvent.press(
      await screen.findByTestId('file-download-start', {}, { timeout: 10_000 }),
    );
    expect(await screen.findByTestId('file-download-done', {}, { timeout: 10_000 })).toBeTruthy();
    const files = [...fs().keys()];
    expect(files.some((k) => k.startsWith('file:///docs/library/ent_c05/'))).toBe(true);
    expect(files.some((k) => /download/i.test(k.replace('file:///docs/nexa-downloads', '')))).toBe(
      false,
    );
    // The index never holds a URL.
    const index = new TextDecoder().decode(fs().get('file:///docs/nexa-downloads-v1.json'));
    expect(index).not.toMatch(/https?:\/\/files\./);
    expect((await mockLibrary!.entitlement('ent_c05'))!.downloadsUsed).toBe(2);

    // Delete (doesn't give it back), download the last one, then none are left.
    await fireEvent.press(screen.getByTestId('file-download-delete'));
    await fireEvent.press(screen.getByTestId('file-download-delete-confirm'));
    expect(await screen.findByTestId('file-download-left')).toHaveTextContent(
      '1 of 3 downloads left',
    );
    await fireEvent.press(screen.getByTestId('file-download-start'));
    await screen.findByTestId('file-download-done', {}, { timeout: 10_000 });
    await fireEvent.press(screen.getByTestId('file-download-delete'));
    await fireEvent.press(screen.getByTestId('file-download-delete-confirm'));
    expect(await screen.findByTestId('file-download-none-left')).toBeTruthy();
    expect(screen.queryByTestId('file-download-start')).toBeNull();
    // The server refuses too.
    const refused = await api.requestLibraryDownload('ent_c05').catch((x: { code: string }) => x);
    expect((refused as { code: string }).code).toBe('DOWNLOAD_LIMIT_REACHED');
  });

  it('offline, shows only downloaded items, and they still open', async () => {
    await openApp('/library/ent_c03'); // audio, downloadable
    await screen.findByTestId('player-audio', {}, { timeout: 10_000 });
    await act(async () => appRouter.back());
    await goTo('/library');
    await fireEvent.press(
      await screen.findByTestId('library-row-ent_c03-more', {}, { timeout: 10_000 }),
    );
    await fireEvent.press(await screen.findByTestId('sheet-download-start'));
    await waitFor(() => expect(useDownloadStore.getState().entries.ent_c03?.status).toBe('done'), {
      timeout: 10_000,
    });

    mockOnline = false;
    useMockControl.setState({ offline: true });
    await act(async () => onlineManager.setOnline(false));
    await act(async () => queryClient.removeQueries({ queryKey: queryKeys.library }));
    await act(async () => appRouter.back());
    await goTo('/library');
    expect(
      await screen.findByTestId('library-offline-banner', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    expect(screen.getByTestId('library-row-ent_c03')).toBeTruthy();
    expect(screen.queryByTestId('library-row-ent_c01')).toBeNull();
    // Opens from the phone without the network.
    await fireEvent.press(screen.getByLabelText(/Open Afrobeats Production Talk/));
    await screen.findByTestId('player-audio', {}, { timeout: 10_000 });
    const audio = (jest.requireMock('expo-audio') as { __players: { source: { uri: string } }[] })
      .__players;
    await waitFor(() =>
      expect(audio.at(-1)!.source.uri).toMatch(/^file:\/\/\/docs\/library\/ent_c03\//),
    );
  });

  it('shows the refunded and expired screens and never asks for their access', async () => {
    const accessSpy = jest.spyOn(api, 'getLibraryAccess');
    await openApp('/library');
    await fireEvent.press(
      await screen.findByLabelText(/Open Black Soap Making Guide/, {}, { timeout: 10_000 }),
    );
    expect(await screen.findByTestId('item-blocked-revoked')).toHaveTextContent(
      /You were refunded, so this item was removed/,
    );
    await act(async () => appRouter.back());
    await fireEvent.press(await screen.findByLabelText(/Open Small Chops for Events/));
    expect(await screen.findByTestId('item-blocked-expired')).toHaveTextContent(
      /Your access to this item ended on 1 November/,
    );
    expect(accessSpy.mock.calls.some(([id]) => id === 'ent_c10' || id === 'ent_c09')).toBe(false);
  });

  it('blocks an item refunded after the library loaded, and removes its download', async () => {
    await openApp('/library/ent_c05');
    await fireEvent.press(
      await screen.findByTestId('file-download-start', {}, { timeout: 10_000 }),
    );
    await screen.findByTestId('file-download-done', {}, { timeout: 10_000 });
    await act(async () => appRouter.back());

    await mockLibrary!.setState('ent_c05', 'revoked'); // refunded on the server (F6)
    await goTo('/library/ent_c05'); // the cached item still says active…
    expect(await screen.findByTestId('file-error-revoked', {}, { timeout: 10_000 })).toBeTruthy();
    // …and the next library refresh deletes the file from the phone.
    await act(async () => appRouter.back());
    await goTo('/library');
    await act(async () => queryClient.invalidateQueries({ queryKey: queryKeys.library }));
    await waitFor(
      () =>
        expect([...fs().keys()].some((k) => k.startsWith('file:///docs/library/ent_c05/'))).toBe(
          false,
        ),
      { timeout: 10_000 },
    );
  });

  it('LINK: the link is only fetched on Reveal and is never kept on the phone', async () => {
    const list = await api.listLibrary({ limit: 50 });
    expect(JSON.stringify(list)).not.toContain('notion.so');
    const accessSpy = jest.spyOn(api, 'getLibraryAccess');

    await openApp('/library');
    await screen.findByTestId('library-row-ent_c04', {}, { timeout: 10_000 });
    // Not prefetched with the other items.
    expect(accessSpy.mock.calls.some(([id]) => id === 'ent_c04')).toBe(false);

    await goTo('/library/ent_c04');
    await screen.findByTestId('link-reveal');
    expect(accessSpy.mock.calls.some(([id]) => id === 'ent_c04')).toBe(false);
    await fireEvent.press(screen.getByTestId('link-reveal'));
    expect(await screen.findByTestId('link-value', {}, { timeout: 10_000 })).toHaveTextContent(
      /notion\.so/,
    );

    // Not on disk, not in the keychain.
    for (const [, bytes] of fs())
      expect(new TextDecoder().decode(bytes)).not.toContain('notion.so');
    const { __keychain } = jest.requireMock('@/lib/auth/keychain') as {
      __keychain: Map<string, string>;
    };
    for (const key of __keychain.keys()) expect(keychainValue(key)).not.toContain('notion.so');

    await act(async () => appRouter.back());
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.libraryAccess('ent_c04'))).toBeUndefined(),
    );
  });

  it('keeps an unpublished product in the library and it still opens', async () => {
    await openApp('/library');
    expect(await screen.findByTestId('library-row-ent_c08', {}, { timeout: 10_000 })).toBeTruthy();
    await goTo('/library/ent_c08');
    expect(await screen.findByTestId('file-not-on-sale', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.queryByTestId('file-error-error')).toBeNull();
    expect(screen.getByTestId('file-download-start')).toBeTruthy();
  });

  it('reports content in three taps and shows the status', async () => {
    await openApp('/library/ent_c01');
    await screen.findByTestId('reader-pdf', {}, { timeout: 10_000 });
    let taps = 0;
    const tap = async (id: string) => {
      taps += 1;
      await fireEvent.press(await screen.findByTestId(id));
    };
    await tap('reader-header-report');
    await tap('report-sheet-reason-broken');
    await tap('report-sheet-send');
    expect(
      await screen.findByTestId('report-sheet-status', {}, { timeout: 10_000 }),
    ).toHaveTextContent('Report received. We’ll look into it.');
    expect(taps).toBe(3);
    await fireEvent.press(screen.getByTestId('report-sheet-close'));
    await act(async () => appRouter.back());
    await goTo('/library');
    expect(
      await screen.findByTestId('library-row-ent_c01-report', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/Report received/);
  });

  it('Simulate purchase puts the item on top and opens it in under 3 s on throttled 4G', async () => {
    config().mockWatermarkMs = 2_000; // stamping starts at purchase and takes 2 s
    await openApp('/product/amakaskincare/shea-butter-skincare-guide');
    expect(
      await screen.findByTestId('simulate-purchase-button', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    useMockControl.setState({ throttle4g: true });

    // Fake timers (renderRouter): Date.now() is the simulated clock, moved only by the simulated
    // delays (4G latency and transfer, watermark stamping, retries), here in 20 ms steps. We
    // call what the button calls, outside act(), because it waits on those fake timers.
    const started = Date.now();
    const purchase = simulatePurchase('prd_006');
    await waitFor(() => expect(screen.getByTestId('reader-first-page')).toBeTruthy(), {
      timeout: 10_000,
      interval: 20,
    });
    await purchase;
    const ms = Date.now() - started;
    console.log(`[timing] Jest, simulated throttled 4G: Simulate purchase → first page ${ms} ms`);
    expect(ms).toBeLessThan(3_000);
    useMockControl.setState({ throttle4g: false });

    const top = (await api.listLibrary({ limit: 1 })).data[0]!;
    expect(top.product.title).toBe('Shea Butter Skincare Guide');
  });

  it('with stamping already done, purchase → first page takes well under a second on 4G', async () => {
    config().mockWatermarkMs = 0;
    await openApp('/product/amakaskincare/shea-butter-skincare-guide');
    await screen.findByTestId('simulate-purchase-button', {}, { timeout: 10_000 });
    useMockControl.setState({ throttle4g: true });
    const started = Date.now();
    const purchase = simulatePurchase('prd_006');
    await waitFor(() => expect(screen.getByTestId('reader-first-page')).toBeTruthy(), {
      timeout: 10_000,
      interval: 20,
    });
    await purchase;
    const ms = Date.now() - started;
    console.log(`[timing] Jest, simulated throttled 4G, no stamping wait: first page ${ms} ms`);
    expect(ms).toBeLessThan(1_000);
    useMockControl.setState({ throttle4g: false });
  });
});
