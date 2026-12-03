import Ionicons from '@expo/vector-icons/Ionicons';
import type { LibraryItem } from '@nexa/api-contract';
import { useEventListener } from 'expo';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Screen, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { AccessErrorState } from './AccessErrorState';
import { downloadOf } from './downloads';
import { ItemHeader } from './ItemHeader';
import { flushProgressNow, recordProgress, startingProgress } from './progress';
import { ReportSheet } from './ReportSheet';
import { stopTiming } from './timing';
import { forgetContentAccess } from './use-content-access';
import { useSecureScreen } from './use-secure-screen';
import { useSignedSource } from './use-signed-source';
import { WatermarkOverlay } from './WatermarkOverlay';

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SKIP_SEC = 15;
/** How often the position is saved while playing (the progress module sends it). */
const SAVE_EVERY_SEC = 5;
/** How often the loaded stream URL is checked (stand-in for segment requests in mock mode). */
const CHECK_EVERY_MS = 5_000;

const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

/** Where to start: the newest saved position, unless it was at the very end. */
function startAt(item: LibraryItem) {
  const p = startingProgress(item.id, item.progress);
  if (p?.positionSec == null) return 0;
  const duration = p.durationSec ?? item.durationSec ?? 0;
  return duration && p.positionSec >= duration - 1 ? 0 : p.positionSec;
}

/**
 * Video and audio player: speed 0.5×–2×, ±15 s, resume from the last position. Audio keeps
 * playing in the background with lock-screen controls. Watermark over video. FLAG_SECURE on
 * Android. A stream URL that runs out mid-play is renewed quietly (see useSignedSource).
 */
export function MediaPlayerScreen({ item }: { item: LibraryItem }) {
  useSecureScreen('nexa-player');
  const [reportOpen, setReportOpen] = useState(false);
  const source = useSignedSource(item.id);

  useEffect(
    () => () => {
      flushProgressNow(item.id);
      forgetContentAccess(item.id);
    },
    [item.id],
  );

  const failed = source.error ?? (source.access.isError ? source.access.error : null);
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="player-screen">
      <ItemHeader
        title={item.product.title}
        subtitle={item.product.store.name}
        onReport={() => setReportOpen(true)}
        testID="player-header"
      />
      {failed && !source.uri ? (
        <AccessErrorState
          error={failed}
          entitlementId={item.id}
          onRetry={() => void source.access.refetch()}
          retrying={source.access.isFetching}
          testID="player-error"
        />
      ) : item.contentKind === 'video' ? (
        <VideoBody item={item} source={source} />
      ) : (
        <AudioBody item={item} source={source} />
      )}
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

type Source = ReturnType<typeof useSignedSource>;

/** Saves the position every few seconds of playback, and when paused. */
function useSavePosition(item: LibraryItem) {
  const lastSaved = useRef(-SAVE_EVERY_SEC);
  return (positionSec: number, durationSec: number, force = false) => {
    if (!durationSec) return;
    if (!force && Math.abs(positionSec - lastSaved.current) < SAVE_EVERY_SEC) return;
    lastSaved.current = positionSec;
    recordProgress(item.id, { positionSec, durationSec });
  };
}

/** Checks the loaded URL while playing; reloads only when the stream really changed. */
function useRenewWhilePlaying(
  source: Source,
  playing: boolean,
  reload: (uri: string) => Promise<void>,
) {
  const latest = useRef({ renew: source.renew, reload });
  useEffect(() => {
    latest.current = { renew: source.renew, reload };
  });
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const { renew, reload: load } = latest.current;
      void renew().then((next) => (next ? load(next) : undefined));
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [playing]);
}

function VideoBody({ item, source }: { item: LibraryItem; source: Source }) {
  const { colors } = useTheme();
  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 1;
    p.staysActiveInBackground = false;
    p.showNowPlayingNotification = false;
  });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(item.durationSec ?? 0);
  const [rate, setRate] = useState(1);
  const started = useRef(false);
  const save = useSavePosition(item);

  useEffect(() => {
    if (!source.uri || started.current) return;
    started.current = true;
    const from = startAt(item);
    void player.replaceAsync({ uri: source.uri }).then(() => {
      player.currentTime = from;
      setTime(from);
      player.play();
    });
  }, [source.uri, player, item]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    setTime(currentTime);
    if (player.duration) setDuration(player.duration);
    save(currentTime, player.duration || duration);
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    setPlaying(isPlaying);
    if (!isPlaying) save(player.currentTime, player.duration || duration, true);
  });
  // A real stream refuses an expired token with an error: renew and carry on.
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status !== 'error') return;
    void source.renew(true).then((next) => (next ? reload(next) : undefined));
  });

  async function reload(next: string) {
    const at = player.currentTime;
    await player.replaceAsync({ uri: next });
    player.currentTime = at;
    player.play();
  }
  useRenewWhilePlaying(source, playing, reload);

  const label = source.access.data?.watermark.label ?? downloadOf(item.id)?.watermarkLabel;
  return (
    <View className="flex-1 gap-4" testID="player-video">
      <View className="aspect-video w-full bg-primary">
        {source.uri ? (
          <VideoView
            player={player}
            nativeControls
            contentFit="contain"
            allowsPictureInPicture={false}
            onFirstFrameRender={() => stopTiming('first frame')}
            style={{ width: '100%', height: '100%' }}
            accessibilityLabel={`Video: ${item.product.title}`}
          />
        ) : (
          <View className="flex-1 items-center justify-center" testID="player-loading">
            <ActivityIndicator color={colors.textInverse} />
          </View>
        )}
        <WatermarkOverlay label={label} testID="player-watermark" />
      </View>
      <Controls
        playing={playing}
        time={time}
        duration={duration}
        rate={rate}
        disabled={!source.uri}
        onToggle={() => (player.playing ? player.pause() : player.play())}
        onSkip={(sec) => player.seekBy(sec)}
        onRate={(r) => {
          player.playbackRate = r;
          setRate(r);
        }}
      />
    </View>
  );
}

function AudioBody({ item, source }: { item: LibraryItem; source: Source }) {
  const player = useAudioPlayer(null, { updateInterval: 1000 });
  const status = useAudioPlayerStatus(player);
  const [rate, setRate] = useState(1);
  const started = useRef(false);
  const timed = useRef(false);
  const save = useSavePosition(item);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!source.uri || started.current) return;
    started.current = true;
    player.replace({ uri: source.uri });
    const from = startAt(item);
    void player.seekTo(from).then(() => player.play());
    player.setActiveForLockScreen(
      true,
      {
        title: item.product.title,
        artist: item.product.store.name,
        artworkUrl: item.product.imageUrl ?? undefined,
      },
      { showSeekForward: true, showSeekBackward: true },
    );
    return () => {
      try {
        player.clearLockScreenControls();
      } catch {
        // already released
      }
    };
  }, [source.uri, player, item]);

  useEffect(() => {
    if (status.isLoaded && !timed.current) {
      timed.current = true;
      stopTiming('audio ready');
    }
    if (status.playing) save(status.currentTime, status.duration);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.isLoaded, status.playing, status.currentTime, status.duration]);

  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !status.playing) save(status.currentTime, status.duration, true);
    wasPlaying.current = status.playing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.playing]);

  async function reload(next: string) {
    const at = player.currentTime;
    player.replace({ uri: next });
    await player.seekTo(at);
    player.play();
  }
  useRenewWhilePlaying(source, status.playing, reload);

  return (
    <View className="flex-1 items-center gap-6 px-5 pt-6" testID="player-audio">
      {item.product.imageUrl ? (
        <Image
          source={{ uri: item.product.imageUrl }}
          contentFit="cover"
          className="aspect-square w-3/4 rounded-xl bg-surface-muted"
          accessible={false}
        />
      ) : null}
      {!source.uri ? <ActivityIndicator testID="player-loading" /> : null}
      <Controls
        playing={status.playing}
        time={status.currentTime}
        duration={status.duration || item.durationSec || 0}
        rate={rate}
        disabled={!source.uri}
        onToggle={() => (status.playing ? player.pause() : player.play())}
        onSkip={(sec) =>
          void player.seekTo(
            Math.min(Math.max(0, status.currentTime + sec), status.duration || Infinity),
          )
        }
        onRate={(r) => {
          player.setPlaybackRate(r);
          setRate(r);
        }}
      />
      <Text className="text-center text-xs text-text-muted">
        Keeps playing when you lock your phone.
      </Text>
    </View>
  );
}

function Controls({
  playing,
  time,
  duration,
  rate,
  disabled,
  onToggle,
  onSkip,
  onRate,
}: {
  playing: boolean;
  time: number;
  duration: number;
  rate: number;
  disabled: boolean;
  onToggle: () => void;
  onSkip: (sec: number) => void;
  onRate: (rate: number) => void;
}) {
  const { colors } = useTheme();
  return (
    <View className="w-full gap-4 px-5">
      <Text className="text-center text-sm text-text-muted" testID="player-time">
        {clock(time)} / {clock(duration)}
      </Text>
      <View className="flex-row items-center justify-center gap-10">
        <Pressable
          onPress={() => onSkip(-SKIP_SEC)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Back 15 seconds"
          testID="player-back-15"
          className="h-12 w-12 items-center justify-center">
          <Ionicons name="play-back-outline" size={30} color={colors.text} />
        </Pressable>
        <Pressable
          onPress={onToggle}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          testID="player-toggle"
          className="h-16 w-16 items-center justify-center rounded-full bg-primary">
          <Ionicons name={playing ? 'pause' : 'play'} size={30} color={colors.textInverse} />
        </Pressable>
        <Pressable
          onPress={() => onSkip(SKIP_SEC)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Forward 15 seconds"
          testID="player-forward-15"
          className="h-12 w-12 items-center justify-center">
          <Ionicons name="play-forward-outline" size={30} color={colors.text} />
        </Pressable>
      </View>
      <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup">
        {SPEEDS.map((s) => (
          <Pressable
            key={s}
            onPress={() => onRate(s)}
            accessibilityRole="radio"
            accessibilityState={{ selected: rate === s }}
            accessibilityLabel={`Speed ${s} times`}
            testID={`player-speed-${s}`}
            className={
              rate === s
                ? 'rounded-full bg-primary px-3 py-1'
                : 'rounded-full bg-surface-muted px-3 py-1'
            }>
            <Text className={rate === s ? 'text-xs text-text-inverse' : 'text-xs text-text'}>
              {s}×
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
