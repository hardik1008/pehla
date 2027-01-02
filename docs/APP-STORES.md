# Publishing the mobile app

You need an Apple Developer account and a Google Play account in the company's name, and a free [Expo](https://expo.dev) account.

1. Choose a permanent ID, such as `in.yourcompany.cashvapas`. It can't change after release.
2. In `apps/mobile`, run `npx eas init` and note the project ID.
3. In Expo, set these for the `production` environment: `APP_ID`, `EXPO_PUBLIC_EAS_PROJECT_ID`, `EXPO_PUBLIC_API_URL` (`https://example.com/api`) and `EXPO_PUBLIC_WEB_URL` (`https://example.com`). A store build stops if the ID or address is missing.
4. Try it on real phones first: `npx eas build --profile preview`. Check sign-in, a store visit, scanning a stall’s QR code, a withdrawal and a notification. The camera is used only to read those codes, so say that when the stores ask.
5. Build and send: `npx eas build --profile production`, then `npx eas submit --profile production`.

Reviewers will ask for a way to sign in. Give them an account with a sample order. Both stores also ask what data you collect. The privacy page lists it, and account deletion is in the app and at `/account`.

Nothing here has been run. It needs your accounts, and the app has only been tested in a browser preview.
