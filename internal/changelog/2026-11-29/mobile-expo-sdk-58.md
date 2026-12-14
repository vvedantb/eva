# Mobile on Expo SDK 58 and native-ui 0.39, with no theme override

- Expo 58.0.26, React Native 0.88.1, React 19.3.0 (the mobile React pin in the root overrides is gone), Expo Router 58, gesture handler 3.3 and the other SDK 58 module versions
- Reanimated 4.8.0 and worklets 0.14.0, one minor above the SDK 58 pins, because native-ui 0.37 and later need the newer Reanimated API
- Some SDK 58 ranges are relaxed to the newest patch older than seven days (`minimumReleaseAge`), so Expo resolves to 58.0.26, not 58.1.0
- `@vvedantb/native-ui` 0.39.0: the theme store, the Neutral palette and the Instrument Sans font come from the kit. Removed `applyEvaTheme`, the Inter font and the colour block in `global.css`
- React Native 0.88 type fixes: element refs use `ComponentRef<typeof View>` and `ComponentRef<typeof TextInput>`, list header, footer and empty slots take `undefined`, `ViewToken` is `ListViewToken`, and the quick task draft saves on the `removed` event (`beforeRemove` is gone)
