# Phone: one openExternalUrl helper; update dialog no longer crashes

- The "Update available" dialog crashed on Download and Install from V Store (`_validateURL` of undefined). `UpdateChecker` from `@vvedantb/native-ui` 0.45.0 defaults `openUrl = Linking.openURL` and calls it detached, so `this` is undefined.
- `UpdateDialog` now passes `openUrl={openExternalUrl}`. Every phone call to `Linking.openURL` goes through `apps/mobile/src/openExternalUrl.ts`.
- Lint: `no-restricted-properties` blocks `Linking.openURL` in phone and shared code, except in the helper.
- Startup: the "Eva closed after an error" dialog showed a JS fatal, but did not mark Android's exit record for the same crash as seen. After Dismiss, the next launch showed the crash again as "Android crash". `loadLastCrash` now always reads (and marks) Android's record first.
- Follow-up: fix the default in `@vvedantb/native-ui` (`openUrl = (url) => Linking.openURL(url)`).
