import type { ConfigContext, ExpoConfig } from 'expo/config';

import { site } from '@nexa/config/site';

/** A build for the stores uses the real API for everything. It stops here if it wouldn't. */
if (process.env.EAS_BUILD_PROFILE === 'production') {
  const { EXPO_PUBLIC_USE_MOCKS, EXPO_PUBLIC_DEV_TOOLS, EXPO_PUBLIC_API_URL } = process.env;
  if (
    EXPO_PUBLIC_USE_MOCKS !== 'false' ||
    EXPO_PUBLIC_DEV_TOOLS === 'true' ||
    !EXPO_PUBLIC_API_URL?.startsWith('https://')
  )
    throw new Error('A production build needs the real API over https, no mocks and no dev tools.');
}

/**
 * app.json holds the static config; this adds what comes from the shared site config
 * (packages/config/site.ts): universal links (iOS) and verified App Links (Android) for the
 * public web domain, so https://{domain}/{store} etc. open the app (F3).
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  scheme: site.scheme,
  // Updates only reach builds with the same native code (app.json: `fingerprint`). Expo Go is the
  // exception: it loads updates by SDK version, so its publish command sets EXPO_GO_UPDATE=true.
  ...(process.env.EXPO_GO_UPDATE === 'true'
    ? { runtimeVersion: { policy: 'sdkVersion' as const } }
    : {}),
  ios: {
    ...config.ios,
    associatedDomains: [`applinks:${site.domain}`, `webcredentials:${site.domain}`],
  },
  android: {
    ...config.android,
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          { scheme: 'https', host: site.domain },
          { scheme: 'https', host: `www.${site.domain}` },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
});
