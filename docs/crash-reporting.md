# Crash reporting

The app is ready for a crash service but has none: **nothing leaves the phone today**. Code:
`apps/mobile/src/lib/crash-reports.ts`.

**What is caught:** a screen that fails to draw (the person sees the crash page), the whole app failing to draw, and any
other error that stops the app. At most 20 reports each time the app runs.

**What a report holds:** the kind, the error's name, a cleaned message, function and file lines, the screen's pattern
(`product/[store]/[product]`), the platform, the app version and the time. **Never:** who it was, typed text, phone
numbers, emails, amounts, links, tokens, order numbers or the server's sentences (only its code). Tests check.

**To connect Sentry** (needs the owner's yes: a new library, an account, and a line in the privacy notice and the
stores' data forms):

1. `npx expo install @sentry/react-native` and a new store build (it has native code).
2. In `app/_layout.tsx`: `sendCrashesTo((report) => Sentry.captureEvent(…))`. Send our report, not the raw error.
3. Switch off Sentry's own extras: `sendDefaultPii: false`, no screenshots, no session replay, no automatic breadcrumbs.

Crashes in native code (outside JavaScript) are only seen once such a library is in the build.
