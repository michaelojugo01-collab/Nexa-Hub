const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const { releaseStub } = require('./release-stubs');

const config = getDefaultConfig(__dirname);

/**
 * expo-router loads `expo-symbols` and `@expo/ui` *if installed* (inside try/catch, for its
 * native Android toolbar, which we don't use). They are only here as unused optional peers,
 * and bundling them adds about 1.2 MB (a 975 KB Material Symbols font plus their code). Not
 * resolving them leaves expo-router's try/catch to skip them, as if they weren't installed.
 * Remove these lines if the app ever uses SF Symbols, Material Symbols or Expo UI on purpose.
 */
const UNUSED_OPTIONAL_PEERS = [/^expo-symbols(\/|$)/, /^@expo\/ui(\/|$)/];
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const stub = releaseStub(moduleName, {
    dev: context.dev,
    useMocks: process.env.EXPO_PUBLIC_USE_MOCKS === 'true',
  });
  if (stub) return { type: 'sourceFile', filePath: stub };
  if (
    UNUSED_OPTIONAL_PEERS.some((re) => re.test(moduleName)) &&
    context.originModulePath.includes(`expo-router${require('path').sep}build`)
  ) {
    throw new Error(`${moduleName} is left out on purpose (metro.config.js)`);
  }
  return resolveRequest
    ? resolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: './src/global.css' });
