// Every test runs twice: once as iOS and once as Android (jest-expo platform presets),
// so platform-specific behaviour (Platform.OS, .ios/.android files) is covered on both.
const shared = {
  // Reanimated 4 / Worklets: load their JS (web) implementations instead of native modules.
  resolver: 'react-native-reanimated/jest/resolver',
  // Gesture handler's own mocks (the Sheet's drag, the image cropper's pinch).
  setupFiles: ['react-native-gesture-handler/jestSetup.js'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Packages that ship untranspiled ESM/TS and must go through Babel.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|expo-router|expo-modules-core|@shopify/flash-list|@noble/.*|standard-navigation|nativewind|react-native-css-interop|@nexa/.*))',
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/src/test/style-mock.js',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testPathIgnorePatterns: ['/node_modules/', '/.expo/'],
};

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    { ...shared, displayName: 'ios', preset: 'jest-expo/ios' },
    { ...shared, displayName: 'android', preset: 'jest-expo/android' },
  ],
};
