const { withAppBuildGradle } = require("expo/config-plugins");

const MARKER = "// Added by apps/mobile/plugins/withEnglishOnlyResources.js";
const BLOCK = `    ${MARKER}
    androidResources {
        localeFilters += ["en"]
    }`;

module.exports = function withEnglishOnlyResources(config) {
  return withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (contents.includes(MARKER)) return mod;
    if (!/^android \{$/m.test(contents)) {
      throw new Error('withEnglishOnlyResources: "android {" not found in app/build.gradle');
    }
    mod.modResults.contents = contents.replace(/^android \{$/m, (line) => `${line}\n${BLOCK}`);
    return mod;
  });
};
