# Real push notifications (FCM and APNs through Expo)

In mock mode nothing here is needed: the mock worker's pushes are shown as **local**
notifications on the phone (same title, body and tap target). This page is for when the real
backend sends pushes through the Expo push service.

**No key, certificate or `google-services.json` goes in the repo.** They live in EAS
(credentials and file secrets) and on the backend.

## How it fits together

1. The app asks for permission in context (after the first purchase or the first sale), gets an
   **Expo push token** (`ExponentPushToken[…]`) and sends it with `POST /v1/devices`. On
   sign-out it calls `DELETE /v1/devices/{id}`.
2. The backend's notification worker sends to the Expo push service
   (`https://exp.host/--/api/v2/push/send`) with the token, title, body, `data.target`,
   `data.notificationId` and the Android `channelId` (the category: `sales`, `orders`,
   `payouts`, `disputes`, `security`, `updates`).
3. Expo delivers through **FCM** (Android) or **APNs** (iOS). The app only needs the token; the
   provider keys are uploaded to Expo, never shipped in the app.

Push tokens need a **development build** on a real device (not Expo Go on Android since SDK 53,
and not a simulator for remote push). See `docs/dev-build.md`.

## 1. The EAS project ID

The app reads `Constants.expoConfig.extra.eas.projectId` (or `Constants.easConfig.projectId`).
`npx eas-cli@latest init` links the project and writes `extra.eas.projectId` into the app
config. It is public, not a secret.

## 2. Android: Firebase and FCM V1

1. Create a Firebase project (console.firebase.google.com), then **Add app → Android** with
   the package name from `packages/config/site.ts` (`android.package`, now `ng.nexahub.app`).
2. Download `google-services.json`. **Do not commit it.** Upload it as an EAS file secret, then
   point the config at it, for example in `app.config.ts`:
   `android.googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json'`
   with `npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --visibility secret`.
   Add `google-services.json` to `.gitignore` if you keep a local copy.
3. Firebase console → Project settings → **Service accounts → Generate new private key**. This
   JSON is a secret.
4. `npx eas-cli@latest credentials` → Android → the build profile → **Google Service Account →
   Upload a Google Service Account Key for push notifications (FCM V1)** → choose the JSON.
   Delete the local file afterwards.
5. Rebuild the development build (`eas build --profile development --platform android`).

## 3. iOS: APNs key

1. Apple Developer account → **Certificates, Identifiers & Profiles → Keys → +** → enable
   **Apple Push Notifications service (APNs)** → download the `.p8` (only once). Note the Key ID
   and your Team ID.
2. `npx eas-cli@latest credentials` → iOS → **Push Notifications: Manage your Apple Push
   Notifications Key** → upload the `.p8` (or let EAS create one when it asks during
   `eas build`). Delete the local file afterwards.
3. The bundle identifier must have the Push Notifications capability (EAS sets it when the
   `expo-notifications` plugin is in `app.json`). Rebuild the development build.

## 4. Send a test push to a dev-build device

1. Install the development build on a real phone, sign in (mock mode is fine), make a purchase
   or a first sale and answer **Turn on notifications → Allow**.
2. Get the token: in mock mode it is in the Dev settings → Notification log flow (the device is
   registered with the mock server); for a quick look, temporarily log it in a dev-only build.
   Never log it in production builds.
3. Open the **Expo push notifications tool** (expo.dev/notifications), paste the token, a title
   and body, and as **data** for example `{"target": {"type": "order", "id": "ord_fx_c_inside"}}`.
   On Android set the **channel** to `orders`.
4. Check the three cases: app closed (tap opens the order), in the background (tap opens it),
   and open (an in-app toast, no system banner; tapping the toast opens it).

Or from a terminal (no keys needed for the Expo service with a valid token):

```sh
curl -H 'Content-Type: application/json' https://exp.host/--/api/v2/push/send -d '{
  "to": "ExponentPushToken[…]",
  "title": "Your purchase is ready",
  "body": "Adire Textile Mockups is in your library.",
  "channelId": "orders",
  "data": { "target": { "type": "order", "id": "ord_fx_c_inside" } }
}'
```

## 5. What stays on the backend

- The worker, templates and preferences (the mock in `packages/mocks/src/notifications/` is
  the reference), and the "hide amounts" text.
- Expo push receipts: check them and delete tokens that come back `DeviceNotRegistered`.
- Email (Resend or SES) and SMS (security and payouts only). WhatsApp is R5.
