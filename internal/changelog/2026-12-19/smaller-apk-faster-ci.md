# Smaller APK and faster CI

## Before

- APK 22.8 MB (eva-apk-0.1.428). The Android JS bundle was 13.4 MB before Hermes; 5.6 MB of it (6,550 modules) was `@tabler/icons-react-native`, because Metro does not tree-shake and the app imports from the barrel.
- `@vvedantb/native-ui` Button imports `@expo/vector-icons` from its barrel, so all 19 icon fonts (4.3 MB) and their glyph maps (460 KB JS) shipped. `_layout.tsx` imported all 8 Instrument Sans weights and used 3.
- The release build compiled every native module for x86_64 too, for a start-up APK that nothing uses. The Gradle step took about 355 s.
- CI cache keys hashed `**/pnpm-lock.yaml`. After install that glob also matched a lockfile inside `node_modules`, so the save key never matched the restore key. Every main push missed the exact cache, then spent about 25 s on prune and a failed upload ("Unable to reserve cache").

## After

- `apps/mobile/babel.config.js` rewrites named imports from `@tabler/icons-react-native` and `@expo/vector-icons` into one deep import per icon, in app code and node_modules. Tabler aliases (for example `IconBoxSeam`) resolve to their real file.
- Measured with `expo export --platform android`: JS bundle 13.4 MB to 7.5 MB, bundled assets 4.65 MB to 0.58 MB.
- `scripts/android-release.config.json` builds arm64-v8a only.
- Cache keys hash the root `pnpm-lock.yaml` only.

## Measured (dry-run release builds on this branch)

- APK 22,802,788 bytes to 18,802,716 bytes (-17.5%). Icons, fonts and arm64-only: 19,673,736. English-only resources (`apps/mobile/plugins/withEnglishOnlyResources.js`) cut `resources.arsc` from 1.49 MB to 0.62 MB. That file is stored uncompressed.
- Gradle "Build signed APK" step: about 355 s to 191 s (arm64 only), then 148 s with a warm ccache (`release-android-apk.yml`, 97 of 97 native compiles hit).
- Fixed a flaky property test that generated invalid punycode hosts (`xn--0`).

## After syncing with main (19 December 2026)

- Main shipped the same icon plugin, font imports, ccache and arm64-only build; this branch keeps main's versions.
- On top of main: APK 19,603,552 to 18,732,524 bytes (-4.4%, English-only resources); `scripts/bench-apk.py` baseline lowered to match. Web total JS 23,057 to 17,819 KiB, first load 476.5 to 473.6 KiB gzip. The pnpm cache-key fix removes 25-28 s of prune and failed save from every main push.

## Web bundle

- Before: 23.1 MB of JS in total, 472 KiB gzip on first load. 8.9 MB was Shiki grammars for 212 languages and 56 themes, pulled in by `@pierre/diffs` through `bundledLanguages`.
- `apps/web/vite/shikiTrim.ts` keeps about 80 common languages (plus the languages they embed) and the github-light and github-dark themes. Other grammars become an empty grammar with the same name, scope and aliases, so those files show as plain text and never throw "language not found". Other themes keep only their editor colours.
- Removed the `vendor-motion` chunk group so motion features can split out of the entry chunk.
- After: 17.8 MB of JS in total (-23%), 469 KiB gzip on first load. `bundle.allJsKiB` budget lowered from 28,000 to 20,000.
- `@vvedantb/ui` 0.106.6 loads `domMax` lazily in `MotionProvider`. First load 473.6 to 441.3 KiB gzip (476.5 on main, -7.4%). `bundle.appGzipKiB` budget lowered from 600 to 480.

## Decisions

- Babel rewrite over a codemod to deep imports: one place, and new barrel imports stay cheap with no lint rule needed.
- Kept `useLegacyPackaging`, R8 and resource shrinking as they are. Tightening the broad ProGuard keep rules needs on-device testing.

## Follow-ups

- Confirm the real APK size and Gradle time on the next release.
- Fix the barrel import in `@vvedantb/native-ui` Button upstream.
