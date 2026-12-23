# Development build

From F5 on, the app uses native code that Expo Go doesn't include (`react-native-pdf`,
`react-native-blob-util`, `expo-screen-capture` with FLAG_SECURE, background audio, and `expo-crypto` since
2026-12-23: a build made before that can't start this code). So day-to-day
work runs on a **development build**: your own debug app with the same native modules as the
release, which loads JavaScript from `pnpm dev`.

- `pnpm dev` → Metro for the development build (`expo start --dev-client`).
- `pnpm dev:go` → Expo Go, still fine for screens without the new native code. The PDF reader
  shows "Needs the development build" there instead of crashing.

## Publishing to Expo Go (EAS Update)

The app is linked to the Expo project `@nexa_007/nexa-hub` (`owner`, `extra.eas.projectId` and
`updates.url` in `apps/mobile/app.json`). The runtime version uses the `fingerprint`
policy: an update only reaches builds with the same native code, so it can't crash an older one.
Expo Go loads updates by SDK version instead (`exposdk:58.0.0`), so the command below sets
`EXPO_GO_UPDATE=true`; never set it for a build or an update for real builds. To publish the current code with the mocks on:

```bash
cd apps/mobile
EXPO_GO_UPDATE=true EXPO_PUBLIC_USE_MOCKS=true npx eas-cli@latest update --branch preview --environment preview --message "<what changed>"
```

Open it in Expo Go with `exp://u.expo.dev/<projectId>/group/<update group ID>` (as a QR code),
or from the update page on expo.dev. Screens with native code Expo Go lacks (PDF reader, SMS
auto-read, screenshot blocking) show a notice or fall back; use the development build for those.

## One-time setup (owner)

1. Create an Expo account and install the CLI: `npx eas-cli@latest login`.
2. In `apps/mobile`: `npx eas-cli@latest init`. This creates the EAS project and adds
   `extra.eas.projectId` (and `owner`) to the app config. Commit that change.
3. Android first (no store account needed):

   ```bash
   cd apps/mobile
   npx eas-cli@latest build --profile development --platform android
   ```

   The `development` profile (`eas.json`) builds a debug **APK** with `expo-dev-client`,
   internal distribution and mock mode on (`EXPO_PUBLIC_USE_MOCKS=true`). EAS prints a QR code
   and a link; open it on the phone to install. It also asks once to create an Android keystore:
   say yes (EAS keeps it).

4. iOS later: `--profile development-simulator --platform ios` for the Simulator (no Apple
   account), or `--profile development` for real iPhones (needs the Apple Developer Program and
   `eas device:create` for each phone).

Rebuild only when native code or config changes: a new native library, a config plugin,
`app.json`/`app.config.ts` permissions or identifiers. JavaScript changes don't need a rebuild.

## Every day

```bash
pnpm dev          # from the repo root, then open the installed "Nexa Hub" dev app
```

The dev app finds Metro on the same Wi-Fi, or scan the QR code in the terminal. With the
phone on USB, `adb reverse tcp:8081 tcp:8081` also works.

## Local builds (optional)

With Android Studio (SDK 36, JDK 17): `npx expo run:android` in `apps/mobile`. It runs
`expo prebuild` and Gradle locally. `android/` and `ios/` are generated and git-ignored; never
edit them by hand.

## What to check on the first F5 build

The first development build is also the **first native compile** of:

- `modules/sms-retriever` (F1, Kotlin, never compiled yet)
- `react-native-pdf` 7.0.5 + `react-native-blob-util` 1.2.0 on React Native 0.88 (New
  Architecture)
- `expo-screen-capture`, and `expo-audio` with background playback on

If `react-native-pdf` fails to build, the likely fix is `@config-plugins/react-native-pdf`,
which would be a new library (ask first).

Checklist on an Android phone (the "done when" items that need a real device):

1. **Simulate purchase → open:** Dev settings → Network → "4G (throttled)" on. Open any
   product page → "Simulate purchase (dev)". Read the `[timing]` line in Metro's log:
   `tap → first page` (PDF) or `tap → first frame` (video). Target: under 3000 ms.
2. **Screenshots blocked:** in the PDF reader and the video/audio player, the power + volume
   screenshot must fail ("Can't take screenshot due to security policy") and Recents must show
   a blank card. Other screens still allow screenshots.
3. **Signed URL expiry:** Dev settings → "Signed URLs last 20 s". Open a video, wait more than
   20 s while it plays: it must keep playing (a fresh URL is fetched quietly; Metro logs
   `[library] access refreshed`).
4. **Resume after restart:** read to page 7 of the sample PDF, swipe the app away, reopen:
   it opens at page 7. The same for an audio/video position.
5. **Background audio:** start the audio sample, lock the phone: the lock-screen controls show
   the title and play/pause; the audio keeps playing.
6. **Device limit:** open "Kente-Inspired Wallpaper Set" (two other devices already use it):
   the device limit screen appears.

Write the numbers from step 1 into the F5 entry in `docs/decisions.md`.
