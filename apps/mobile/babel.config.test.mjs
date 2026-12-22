import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const mobileDir = path.dirname(fileURLToPath(import.meta.url));
const babel = createRequire(path.join(mobileDir, "package.json"))("@babel/core");

test("babel config resolves every preset and plugin for an Android release bundle", () => {
  const options = babel.loadOptions({
    cwd: mobileDir,
    root: mobileDir,
    envName: "production",
    filename: path.join(mobileDir, "app/_layout.tsx"),
    caller: {
      name: "metro",
      bundler: "metro",
      platform: "android",
      isDev: false,
      isServer: false,
    },
  });

  assert.ok(options, "babel.config.js was ignored for app/_layout.tsx");
  assert.ok(options.plugins.length > 0, "presets resolved to no plugins");
});

test("mobile bundles import individual icons and preserve aliases", () => {
  const appDir = mobileDir;
  const local = createRequire(path.resolve(appDir, "package.json"));
  const code = babel.transformSync(
    'import { IconX as Close, Icon123 } from "@tabler/icons-react-native"; import { MaterialIcons } from "@expo/vector-icons";',
    { configFile: false, babelrc: false, ast: true, plugins: [[local("../../scripts/mobile-icons.cjs"), { appDir }]] },
  );
  assert.deepEqual(code.ast.program.body.map(node => [node.specifiers[0].local.name, node.source.value]), [
    ["Close", "@tabler/icons-react-native/IconX"],
    ["Icon123", "@tabler/icons-react-native/IconNumber123"],
    ["MaterialIcons", "@expo/vector-icons/MaterialIcons"],
  ]);
  for (const node of code.ast.program.body) assert.ok(local.resolve(node.source.value));
});
