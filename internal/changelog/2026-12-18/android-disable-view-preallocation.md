# Android: turn off Fabric view preallocation to stop the parentView crash

- 0.1.394 still crashed with `Unable to find parentView for tag`. React Native 0.88.1 has a preallocation race: a View created off the main thread and flattened by the next commit keeps its tag with no native view, so a later remove crashes (react/react-native#60019).
- The upstream fix is only in 0.90 nightlies; 0.88.2 and 0.89.1 (Expo SDK 59) do not have it.
- New config plugin `apps/mobile/plugins/withDisableViewPreallocation.js` sets React Native's `disableViewPreallocationAndroid` flag in `MainApplication.kt`. Views are now created at mount time. Remove the plugin once the app ships a React Native release with the fix.
