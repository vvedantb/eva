# Phone: one openExternalUrl helper; update dialog no longer crashes

- The "Update available" dialog crashed on Download and Install from V Store (`_validateURL` of undefined). `UpdateChecker` from `@vvedantb/native-ui` 0.45.0 defaults `openUrl = Linking.openURL` and calls it detached, so `this` is undefined.
- `UpdateDialog` now passes `openUrl={openExternalUrl}`. Every phone call to `Linking.openURL` goes through `apps/mobile/src/openExternalUrl.ts`.
- Lint: `no-restricted-properties` blocks `Linking.openURL` in phone and shared code, except in the helper.
- Follow-up: fix the default in `@vvedantb/native-ui` (`openUrl = (url) => Linking.openURL(url)`).
