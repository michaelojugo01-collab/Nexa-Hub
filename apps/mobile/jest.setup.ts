// Reanimated 4: use its official Jest setup so animations run synchronously.
require('react-native-reanimated').setUpTests?.();

// Gesture handler would install native UI-runtime bindings, which Jest's web worklets can't.
jest.mock('react-native-gesture-handler/src/handlers/gestures/installUIRuntimeBindings', () => ({
  installUIRuntimeBindings: () => {},
}));
jest.mock(
  'react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings',
  () => ({
    installUIRuntimeBindings: () => {},
  }),
);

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

// expo-crypto is native: Node's own secure source stands in for it.
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA512: 'SHA-512' },
  digest: (name: string, data: Uint8Array) =>
    jest.requireActual<typeof import('crypto')>('crypto').webcrypto.subtle.digest(name, data),
  randomUUID: jest.fn(() => jest.requireActual<typeof import('crypto')>('crypto').randomUUID()),
  // AES-GCM, as the phone does it: 12 bytes of nonce, the text, then the tag.
  AESEncryptionKey: {
    generate: async () => mockAesKey(jest.requireActual('crypto').randomBytes(32)),
    import: async (text: string) => mockAesKey(Buffer.from(text, 'base64')),
  },
  AESSealedData: { fromCombined: (text: string) => mockSealed(Buffer.from(text, 'base64')) },
  aesEncryptAsync: async (plain: Uint8Array, key: { raw: Buffer }) => {
    const crypto = jest.requireActual<typeof import('crypto')>('crypto');
    const nonce = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key.raw, nonce);
    const text = Buffer.concat([c.update(plain), c.final()]);
    return mockSealed(Buffer.concat([nonce, text, c.getAuthTag()]));
  },
  aesDecryptAsync: async (sealed: { raw: Buffer }, key: { raw: Buffer }) => {
    const crypto = jest.requireActual<typeof import('crypto')>('crypto');
    const d = crypto.createDecipheriv('aes-256-gcm', key.raw, sealed.raw.subarray(0, 12));
    d.setAuthTag(sealed.raw.subarray(-16));
    return new Uint8Array(Buffer.concat([d.update(sealed.raw.subarray(12, -16)), d.final()]));
  },
}));
const mockAesKey = (raw: Buffer) => ({
  raw,
  encoded: async () => raw.toString('base64'),
});
const mockSealed = (raw: Buffer) => ({ raw, combined: async () => raw.toString('base64') });

// The camera: a plain view that keeps its props, so a test can "scan" (`__camera.scan(text)`).
jest.mock('expo-camera', () => {
  const React = require('react');
  const { View } = require('react-native');
  const state = { permission: { granted: true, canAskAgain: true }, onScan: undefined as unknown };
  return {
    __camera: {
      state,
      scan: (data: string) =>
        (state.onScan as ((mockScan: object) => void) | undefined)?.({ data }),
    },
    CameraView: (props: { onBarcodeScanned?: unknown; testID?: string }) => {
      state.onScan = props.onBarcodeScanned;
      // Reflect.get keeps NativeWind's JSX transform from rewriting this call.
      return Reflect.get(React, 'createElement')(View, { testID: props.testID });
    },
    useCameraPermissions: () => [state.permission, jest.fn(async () => state.permission)],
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
    list() {
      const names = new Set<string>();
      for (const uri of files.keys())
        if (uri.startsWith(`${this.uri}/`))
          names.add(uri.slice(this.uri.length + 1).split('/')[0]!);
      return [...names].map((n) => new MockDirectory(this, n));
    }
    delete() {
      for (const uri of [...files.keys()])
        if (uri === this.uri || uri.startsWith(`${this.uri}/`)) files.delete(uri);
    }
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
// expo-haptics: recorded, so tests can check which moments vibrate.
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => {}),
  selectionAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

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

// expo-notifications (F9): a stand-in with steerable permission, a push token, scheduled
// local notifications and tap events. `__notifications` lets tests drive it:
//   __notifications.state.requestResult = 'denied'; __notifications.tap(content);
jest.mock('expo-notifications', () => {
  const received = new Set<(mockArg: unknown) => void>();
  const responses = new Set<(mockArg: unknown) => void>();
  const tokens = new Set<(mockArg: unknown) => void>();
  const fresh = () => ({
    status: 'undetermined' as 'undetermined' | 'granted' | 'denied',
    canAskAgain: true,
    requestResult: 'granted' as 'granted' | 'denied',
    requests: 0,
    token: 'ExponentPushToken[jest-device-1]',
    scheduled: [] as { content: Record<string, unknown>; trigger: unknown }[],
    shown: [] as { content: Record<string, unknown> }[],
    channels: new Map<string, Record<string, unknown>>(),
    lastResponse: null as unknown,
    badge: 0,
  });
  let mockHandler: { handleNotification: (n: unknown) => Promise<Record<string, boolean>> } | null =
    null;
  const api = {
    state: fresh(),
    reset() {
      api.state = fresh();
      received.clear();
      responses.clear();
      tokens.clear();
    },
    /** The user taps a notification (app running or in the background). */
    tap(content: Record<string, unknown>) {
      const response = {
        actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
        notification: { request: { identifier: `n${Date.now()}`, content } },
      };
      responses.forEach((l) => l(response));
    },
    /** The app was opened from a notification while it was closed. */
    openedFrom(content: Record<string, unknown>) {
      api.state.lastResponse = {
        actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
        notification: { request: { identifier: 'cold', content } },
      };
    },
    rotateToken(token: string) {
      api.state.token = token;
      tokens.forEach((l) => l({ type: 'android', data: token }));
    },
  };
  const perm = () => ({
    status: api.state.status,
    granted: api.state.status === 'granted',
    canAskAgain: api.state.canAskAgain,
    expires: 'never',
  });
  return {
    __notifications: api,
    AndroidImportance: {
      UNKNOWN: 0,
      UNSPECIFIED: 1,
      NONE: 2,
      MIN: 3,
      LOW: 4,
      DEFAULT: 5,
      HIGH: 6,
      MAX: 7,
    },
    DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
    setNotificationHandler: (h: typeof mockHandler) => {
      mockHandler = h;
    },
    getPermissionsAsync: async () => perm(),
    requestPermissionsAsync: async () => {
      api.state.requests += 1;
      if (api.state.status === 'undetermined') {
        api.state.status = api.state.requestResult;
        api.state.canAskAgain = api.state.requestResult === 'granted';
      }
      return perm();
    },
    getExpoPushTokenAsync: async () => ({ type: 'expo', data: api.state.token }),
    addPushTokenListener: (l: (mockArg: unknown) => void) => {
      tokens.add(l);
      return { remove: () => tokens.delete(l) };
    },
    setNotificationChannelAsync: async (id: string, channel: Record<string, unknown>) => {
      api.state.channels.set(id, channel);
      return channel;
    },
    scheduleNotificationAsync: async (request: {
      content: Record<string, unknown>;
      trigger: unknown;
    }) => {
      api.state.scheduled.push(request);
      const notification = {
        request: { identifier: `n${api.state.scheduled.length}`, ...request },
      };
      const behaviour = mockHandler ? await mockHandler.handleNotification(notification) : null;
      if (behaviour?.shouldShowBanner) api.state.shown.push(request);
      received.forEach((l) => l(notification));
      return `n${api.state.scheduled.length}`;
    },
    addNotificationReceivedListener: (l: (mockArg: unknown) => void) => {
      received.add(l);
      return { remove: () => received.delete(l) };
    },
    addNotificationResponseReceivedListener: (l: (mockArg: unknown) => void) => {
      responses.add(l);
      return { remove: () => responses.delete(l) };
    },
    getLastNotificationResponseAsync: async () => api.state.lastResponse,
    clearLastNotificationResponseAsync: async () => {
      api.state.lastResponse = null;
    },
    setBadgeCountAsync: async (n: number) => {
      api.state.badge = n;
      return true;
    },
  };
});

jest.mock('expo-device', () => ({ isDevice: true }));

// react-native-gifted-charts (F11) schedules width animations with setTimeout even when not
// animated; they would fire after a test file ends. Screens get a stand-in that draws nothing
// (tests read the figures, tables and summaries); charts.test.tsx uses the real library.
jest.mock('react-native-gifted-charts', () => ({
  LineChart: () => null,
  BarChart: () => null,
  PieChart: () => null,
}));

// Tests behave like a development build (jest-expo reports Expo Go). Push is skipped in Expo Go
// on Android (push-device.ts); push-device-expo-go.test.ts covers that case.
jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: () => false }));

// React Native's StatusBar schedules its update with setImmediate and cancels it on unmount.
// When it mounts under fake timers (renderRouter) and unmounts after real timers are back, the
// real clearImmediate receives a fake handle: Node then miscounts its pending immediates, never
// runs the next one, and Jest cannot exit after the file. A fake handle can't be cleared by the
// real function anyway, so ignore those. (Fake timers keep this wrapper as the original.)
{
  const realClearImmediate = global.clearImmediate;
  const RealImmediate = setImmediate(() => {}).constructor;
  global.clearImmediate = ((handle?: NodeJS.Immediate) => {
    if (handle instanceof RealImmediate) realClearImmediate(handle);
  }) as typeof clearImmediate;
}

// The app's shared QueryClient keeps a cache-cleanup timer (5 minutes by default) for every
// entry nothing is reading, e.g. the profile that sign-in writes. A timer started before
// renderRouter turns on fake timers is real, and once fake timers are on nothing can cancel it,
// so Jest would not exit after the file. Tests never start these timers (as in test/render.tsx).
jest.mock('@/lib/api/query-client', () => {
  const actual = jest.requireActual('@/lib/api/query-client');
  const defaults = actual.queryClient.getDefaultOptions();
  actual.queryClient.setDefaultOptions({
    ...defaults,
    queries: { ...defaults.queries, gcTime: Infinity },
    mutations: { ...defaults.mutations, gcTime: Infinity },
  });
  return actual;
});

// Timers a test file leaves running (a poll, a cache's clean-up, a delayed save) are stopped when it
// ends (audit T-02): otherwise they fire into the next file and keep Jest's workers from exiting.
{
  const running = new Set<ReturnType<typeof setTimeout>>();
  for (const name of ['setTimeout', 'setInterval'] as const) {
    const real = global[name] as (...args: unknown[]) => ReturnType<typeof setTimeout>;
    const tracked = (...args: unknown[]) => {
      const timer = real(...args);
      running.add(timer);
      return timer;
    };
    global[name] = Object.assign(tracked, real) as never;
  }
  const stop = global.clearTimeout;
  afterAll(() => {
    for (const timer of running) stop(timer);
    running.clear();
  });
}
