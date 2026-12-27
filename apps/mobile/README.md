# @eva/mobile

Android companion app for Eva. It tells you when an agent needs your input or someone mentions you, and lets you answer and reply from your phone. It is not a copy of the web app.

- Android only. Distribution is by sideloaded APK from GitHub Releases (see [RELEASE.md](RELEASE.md)). Eva is also in V Store, which installs updates over the app. The code is cross-platform; iOS needs a paid Apple developer account for installs and push.
- Expo SDK 58 (React Native 0.88), Expo Router, NativeWind, Clerk. UI from `@vvedantb/native-ui` (pinned to a git commit, see below): `/auth` (sign-in), `/tab-bar` (floating tabs), `/ai` (chat parts), `/layout`, `/primitives`, `/toast`.
- Data comes live from the same Convex deployment as the web app, through `api` from `@eva/backend`.

## What it does

| Screen | Data |
| --- | --- |
| Inbox | `notifications.list`. Tap opens the chat (`chatTarget`), or the web page for docs and comments. |
| Sessions | `mobile.listChats`: recent open sessions across every repo you can access. A help-circle marks a session waiting on your answer. |
| Chat | `chats.get`, `messages.listByParent`, `turns.getChatStatus`, `pendingQuestions.getActive`. Agent questions dock in place of the composer. Every chat (session, quick task, project) replies with `chats.send`, stops with `chats.stop` and picks a model with `chats.setModel`, as the web. |
| Settings | Account and sign out. Sign-out removes this phone's push token. |

Push (see `packages/backend/convex/push.ts`) goes out for:

- an agent's blocking question (`pendingQuestions.post`);
- `mention` and `routed_question` notifications (`createNotification`).

## Setup

1. Copy `.env.example` to `.env.local` and fill in the web app's Clerk publishable key, Convex URL and web origin.
2. `pnpm install` at the repository root.
3. `pnpm --filter @eva/mobile prebuild`, then `pnpm --filter @eva/mobile android` with a device or emulator connected. This needs JDK 17 and the Android SDK.

The app uses native modules (notifications, secure store), so Expo Go cannot run it. Use a debug build.

### Web preview (screenshots)

The sandbox has no emulator, so screens are checked in a browser build: `pnpm --filter @eva/mobile web:export` writes a static site (`web.output: "single"`), which any static server with an index.html fallback can serve. Push is off on web (`src/push/push.web.ts`): expo-notifications has no web version of `useLastNotificationResponse`.

### Push (one-time, owner only)

Push works only after these steps. Until then the app runs normally and does not register for push.

Eva uses the same push path as Velth: the app asks Expo for a push token, Convex sends through the Expo push service (`packages/backend/convex/push.ts`), and Expo delivers through Firebase Cloud Messaging (FCM) v1. Convex does not call FCM directly.

1. Use the **Velth Firebase project**. Do not create a new one. In its console, add an Android app with package `com.projectvdotuk.eva` and download `google-services.json`.
2. Save the file as `apps/mobile/google-services.json`. `app.config.ts` picks it up when it exists. Commit it once it is the real file for `com.projectvdotuk.eva`, as Velth does. It holds no secret: it has the public client keys only. This repository does not hold a placeholder, because a fake file builds an app that cannot get a token.
3. Create the Expo project under the `projectvdotuk` account (the same account as Velth). `app.config.ts` already sets `owner: "projectvdotuk"`, so the project is created there. Log in to Expo as a member of `@projectvdotuk`, then run:

   ```sh
   cd apps/mobile
   npx eas-cli@latest init
   ```

   Copy the printed project id into `EAS_PROJECT_ID` in `.env.local` for local builds, and set it as the `EAS_PROJECT_ID` repository variable for release builds. Do not commit the id.
4. Create a service account key for the Velth Firebase project (Project settings, Service accounts) and upload it to Expo with `eas credentials` (Android, the Google Service Account Key for Push Notifications, FCM V1). Expo then sends through FCM for `com.projectvdotuk.eva`. Do not commit the service account key.

Without `google-services.json`, `getExpoPushTokenAsync` fails and the app skips registration. Without `EAS_PROJECT_ID`, it skips registration before that call.

### Google sign-in

The redirect is `eva://sso-callback`. If Google sign-in fails with a redirect error, allow that URL in the Clerk dashboard (native applications). Email and password need no change.

### Release APK

`plugins/withReleaseSigning.js` signs `assembleRelease` with the keys in `keystore.properties` at the repository root (gitignored) or the `ANDROID_KEY*` environment variables. Debug builds need none.

GitHub Actions builds and publishes the signed APK. See [RELEASE.md](RELEASE.md) for the secrets, the variables, the tag prefix (`eva-apk-`) and how to build locally.

A new native module needs a new APK. `react-native-gesture-handler` (the sheet drags, from November 2026) and `react-native-keyboard-controller` (the composer and transcript follow the keyboard, from November 2026) are two: install the first APK built after each. Both are autolinked, so they need no config plugin and no workflow change.

Keyboard: the chat composer, its Scroll to end button and the transcript follow the keyboard frame by frame, and a drag down on the transcript moves the keyboard with the finger once the finger reaches the composer. That drag needs iOS or Android 11+; on Android 10 and below a drag on the transcript lowers the keyboard at once, as before.

### UI kit pin

`@vvedantb/native-ui` is pinned to a git commit of `vvedantb/packages` main (0.14.0) in `package.json`, because the npm publish of 0.14.0 failed: CI needs the npm trusted publisher set up for the package. Move to `^0.14.0` once npm has it.

## Changing the package name

`android.package` in `app.config.ts` can change at any time. Android treats a new package as a different app: install it fresh and sign in again. Its push token registers again on first launch.

## Not in v1

Starting sessions or tasks, replies to quick tasks and projects, terminal, diffs and PR review.
