const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const { defineExpoMetroConfig } = require("@vvedantb/config");

const projectRoot = __dirname;

const SINGLETONS = [
  "convex",
  "react",
  "react-dom",
  "react-native-gesture-handler",
  "react-native-keyboard-controller",
];

const WEB_ONLY_MODULES = new Set(["react-dom", "react-dom/client"]);
const ZOD_LOCALE_BARREL = /[\\/]zod[\\/]v4[\\/](classic|core)[\\/]/;

function isUnusedOnNative(originModulePath, moduleName) {
  return (
    WEB_ONLY_MODULES.has(moduleName) ||
    (moduleName.endsWith("/locales/index.js") && ZOD_LOCALE_BARREL.test(originModulePath))
  );
}

const config = defineExpoMetroConfig({
  projectRoot,
  getDefaultConfig,
  withNativeWind,
  input: path.join(projectRoot, "global.css"),
  nativeWindConfig: path.join(projectRoot, "tailwind.config.js"),
  inlineRem: 16,
  singletons: SINGLETONS,
});

const { resolveRequest } = config.resolver;

module.exports = {
  ...config,
  resolver: {
    ...config.resolver,
    resolveRequest: (context, moduleName, platform) =>
      platform !== "web" && isUnusedOnNative(context.originModulePath, moduleName)
        ? { type: "empty" }
        : (resolveRequest ?? context.resolveRequest)(context, moduleName, platform),
  },
};
