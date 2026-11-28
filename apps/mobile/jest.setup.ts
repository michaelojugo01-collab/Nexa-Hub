// Reanimated 4: use its official Jest setup so animations run synchronously.
require('react-native-reanimated').setUpTests?.();

// In-memory keychain so session code can be tested end to end. `__keychain` lets tests inspect it.
jest.mock('@/lib/auth/keychain', () => {
  const memory = new Map<string, string>();
  return {
    __keychain: memory,
    keychain: {
      get: async (key: string) => memory.get(key) ?? null,
      set: async (key: string, value: string) => {
        memory.set(key, value);
      },
      remove: async (key: string) => {
        memory.delete(key);
      },
    },
  };
});

// Network state: online by default. Tests that need offline mock '@/lib/use-online'.
jest.mock('expo-network', () => ({
  useNetworkState: () => ({ isConnected: true, isInternetReachable: true, type: 'WIFI' }),
  addNetworkStateListener: () => ({ remove: () => {} }),
  getNetworkStateAsync: async () => ({
    isConnected: true,
    isInternetReachable: true,
    type: 'WIFI',
  }),
  NetworkStateType: { WIFI: 'WIFI', NONE: 'NONE' },
}));

// expo-file-system: an in-memory file system (drafts, upload progress, mock products).
// `__fs` lets tests create files: __fs.set('file:///docs/a.pdf', new Uint8Array(n)).
jest.mock('expo-file-system', () => {
  const files = new Map<string, Uint8Array>();
  const join = (...parts: (string | { uri: string })[]) =>
    parts
      .map((p) => (typeof p === 'string' ? p : p.uri))
      .join('/')
      .replace(/([^:/])\/{2,}/g, '$1/');
  const encode = (s: string) => new TextEncoder().encode(s);
  class MockFile {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(...parts);
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.byteLength ?? 0;
    }
    get name() {
      return this.uri.split('/').pop() ?? '';
    }
    create() {
      if (!files.has(this.uri)) files.set(this.uri, new Uint8Array());
    }
    write(content: string | Uint8Array) {
      files.set(this.uri, typeof content === 'string' ? encode(content) : content);
    }
    async text() {
      return new TextDecoder().decode(files.get(this.uri) ?? new Uint8Array());
    }
    textSync() {
      return new TextDecoder().decode(files.get(this.uri) ?? new Uint8Array());
    }
    async bytes() {
      return files.get(this.uri) ?? new Uint8Array();
    }
    delete() {
      files.delete(this.uri);
    }
    copy(dest: MockFile) {
      files.set(dest.uri, files.get(this.uri) ?? new Uint8Array());
    }
    open() {
      const data = files.get(this.uri) ?? new Uint8Array();
      return {
        offset: 0,
        size: data.byteLength,
        readBytesSync(length: number) {
          const chunk = data.slice(this.offset, this.offset + length);
          this.offset += chunk.byteLength;
          return chunk;
        },
        close() {},
      };
    }
  }
  class MockDirectory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(...parts);
    }
    get exists() {
      return true;
    }
    create() {}
  }
  return {
    __fs: files,
    File: MockFile,
    Directory: MockDirectory,
    Paths: { document: { uri: 'file:///docs' }, cache: { uri: 'file:///cache' } },
  };
});

// Media players and the document picker are native: simple stand-ins in Jest. Players keep
// their listeners so tests can emit events; `__players` lists every player created.
jest.mock('expo-video', () => {
  const React = require('react');
  const players: unknown[] = [];
  function makePlayer() {
    const listeners = new Map<string, Set<(p: unknown) => void>>();
    const player = {
      playing: false,
      currentTime: 0,
      duration: 10,
      playbackRate: 1,
      loop: false,
      timeUpdateEventInterval: 0,
      staysActiveInBackground: false,
      showNowPlayingNotification: false,
      source: null as unknown,
      replaceCount: 0,
      addListener(event: string, cb: (p: unknown) => void) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(cb);
        return { remove: () => listeners.get(event)?.delete(cb) };
      },
      emit(event: string, payload: unknown) {
        listeners.get(event)?.forEach((cb) => cb(payload));
      },
      play: jest.fn(() => {
        player.playing = true;
        player.emit('playingChange', { isPlaying: true });
      }),
      pause: jest.fn(() => {
        player.playing = false;
        player.emit('playingChange', { isPlaying: false });
      }),
      replaceAsync: jest.fn(async (source: unknown) => {
        player.source = source;
        player.replaceCount += 1;
      }),
      replace: jest.fn((source: unknown) => {
        player.source = source;
      }),
      seekBy: jest.fn((s: number) => {
        player.currentTime = Math.max(0, player.currentTime + s);
      }),
      release: jest.fn(),
    };
    players.push(player);
    return player;
  }
  return {
    __players: players,
    VideoView: () => null,
    useVideoPlayer: (_source: unknown, setup?: (p: unknown) => void) => {
      const [player] = React.useState(() => {
        const p = makePlayer();
        setup?.(p);
        return p;
      });
      return player;
    },
  };
});
jest.mock('expo-audio', () => {
  const React = require('react');
  const players: unknown[] = [];
  type MockStatus = { playing: boolean; currentTime: number; duration: number; isLoaded: boolean };
  type MockAudio = {
    status: MockStatus;
    update: (patch: Partial<MockStatus>) => void;
    [mockKey: string]: unknown;
  };
  function makePlayer(): MockAudio {
    const subs = new Set<() => void>();
    const player: MockAudio = {
      status: { playing: false, currentTime: 0, duration: 20, isLoaded: false },
      source: null as unknown,
      lockScreen: null as unknown,
      rate: 1,
      update(patch: Partial<MockStatus>) {
        player.status = { ...player.status, ...patch };
        subs.forEach((s) => s());
      },
      subscribe(cb: () => void) {
        subs.add(cb);
        return () => subs.delete(cb);
      },
      get currentTime() {
        return player.status.currentTime;
      },
      play: jest.fn(() => player.update({ playing: true })),
      pause: jest.fn(() => player.update({ playing: false })),
      replace: jest.fn((source: unknown) => {
        player.source = source;
        player.update({ isLoaded: true });
      }),
      seekTo: jest.fn(async (sec: number) => player.update({ currentTime: sec })),
      setPlaybackRate: jest.fn((r: number) => {
        player.rate = r;
      }),
      setActiveForLockScreen: jest.fn((active: boolean, meta: unknown) => {
        player.lockScreen = active ? meta : null;
      }),
      clearLockScreenControls: jest.fn(),
    };
    players.push(player);
    return player;
  }
  return {
    __players: players,
    setAudioModeAsync: jest.fn(async () => {}),
    useAudioPlayer: () => {
      const [player] = React.useState(() => makePlayer());
      return player;
    },
    useAudioPlayerStatus: (player?: {
      subscribe: (cb: () => void) => () => void;
      status: unknown;
    }) => {
      const fallback = { playing: false, currentTime: 0, duration: 30, isLoaded: false };
      return React.useSyncExternalStore(
        player?.subscribe ?? (() => () => {}),
        () => player?.status ?? fallback,
      );
    },
  };
});

// Secure PDF reader (react-native-pdf): renders a View, "loads" 12 pages, and keeps its
// latest props so tests can turn pages (`__pdf.props.onPageChanged(5, 12)`).
jest.mock('react-native-pdf', () => {
  const React = require('react');
  const { View } = require('react-native');
  const state: { props: Record<string, unknown> | null; page: number | null } = {
    props: null,
    page: null,
  };
  function Pdf(props: Record<string, unknown> & { ref?: unknown }) {
    state.props = props;
    React.useImperativeHandle(props.ref, () => ({
      setPage: (n: number) => {
        state.page = n;
        (props.onPageChanged as (...args: number[]) => void)?.(n, 12);
      },
    }));
    React.useEffect(() => {
      (props.onLoadComplete as (...args: number[]) => void)?.(12);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // Reflect.get keeps NativeWind's JSX transform from rewriting this call.
    return Reflect.get(React, 'createElement')(View, { testID: props.testID });
  }
  return { __esModule: true, default: Pdf, __pdf: state };
});

// Receipts (F6): PDF from HTML, and the share sheet.
jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///cache/receipt.pdf', numberOfPages: 1 })),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));
// The hosted checkout browser (real API only; mock mode uses the MOCK CHECKOUT screen).
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(async () => ({ type: 'cancel' })),
  openBrowserAsync: jest.fn(async () => ({ type: 'cancel' })),
}));

// FLAG_SECURE and screenshot detection.
jest.mock('expo-screen-capture', () => ({
  usePreventScreenCapture: jest.fn(),
  addScreenshotListener: jest.fn(() => ({ remove: jest.fn() })),
}));

// Bundled sample files (mock content): plain file URIs in Jest.
jest.mock('@/mocks/content-files', () => ({
  sampleFileUri: async (file: string) => `file:///bundle/${file}`,
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));
