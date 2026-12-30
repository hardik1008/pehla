# Turning on push notifications

## Browsers
1. Run `pnpm --filter @cashvapas/api push-keys` once.
2. Put the pair in the API's environment as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, and set `WEB_PUSH_CONTACT` to `mailto:` and your address.
3. Use HTTPS. Browsers only allow push there, or on localhost.
4. Let the API reach `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com` and `*.notify.windows.com`.

Keep the same keys for good: changing them unsubscribes every browser. On iPhone, people must add the site to their Home Screen first (iOS 16.4 or later).

## The iOS and Android app
Push doesn't work in simulators for Android without Google Play, and Expo Go can't receive it on Android, so use a development build on a real phone.

1. Set your own `bundleIdentifier` and `package` in `apps/mobile/app.json`.
2. In `apps/mobile`, run `npx eas init` and put the project id in `.env` as `EXPO_PUBLIC_EAS_PROJECT_ID`.
3. **Android:** create a Firebase project, add the app, download `google-services.json` and point `android.googleServicesFile` in `app.json` at it. Upload the FCM V1 service account key with `npx eas credentials`.
4. **iOS:** you need a paid Apple Developer account. `npx eas credentials` creates the push key.
5. Build with `npx eas build --profile development`, install it, sign in, open **You**, turn notifications on and tap **Send a test**.
6. Let the API reach `exp.host`.

## How it behaves
- Each device has its own delivery with up to five tries, so a retry never repeats on another device. Uninstalled apps and unsubscribed browsers are removed.
- 10pm to 8am India time is quiet. Drop reminders and failed withdrawals still arrive.
- A phone that signs in as someone else stops getting the first person's updates, including ones already waiting.
- A drop reminder more than 30 minutes late is discarded.
