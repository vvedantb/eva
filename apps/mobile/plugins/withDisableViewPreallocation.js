const { withMainApplication } = require("expo/config-plugins");

const MARKER = "// Added by apps/mobile/plugins/withDisableViewPreallocation.js";
const ANCHOR = "loadReactNative(this)";
const IMPORTS = [
  "import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags",
  "import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlagsDefaults",
];
const OVERRIDE = `    ${MARKER}
    ReactNativeFeatureFlags.dangerouslyForceOverride(object : ReactNativeNewArchitectureFeatureFlagsDefaults() {
      override fun disableViewPreallocationAndroid(): Boolean = true
    })`;

/**
 * Turns off Fabric view preallocation on Android. In React Native 0.88 a View preallocated off the main thread
 * and flattened by the next commit leaves its tag allocated with no native view, so a later remove crashes with
 * `Unable to find parentView for tag` (https://github.com/react/react-native/pull/60019, not in 0.89.1). Remove this plugin once
 * the app ships a React Native release with that fix.
 */
module.exports = function withDisableViewPreallocation(config) {
  return withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    if (contents.includes(MARKER)) return mod;
    if (!contents.includes(ANCHOR)) {
      throw new Error(`withDisableViewPreallocation: "${ANCHOR}" not found in MainApplication.kt`);
    }
    contents = contents.replace(/^package .+$/m, (line) => `${line}\n\n${IMPORTS.join("\n")}`);
    contents = contents.replace(new RegExp(`^(\\s*)${ANCHOR.replace(/[()]/g, "\\$&")}\\s*$`, "m"), (line) => `${line}\n${OVERRIDE}`);
    mod.modResults.contents = contents;
    return mod;
  });
};
