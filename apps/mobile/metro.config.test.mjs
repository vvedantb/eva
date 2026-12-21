import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const { resolver } = createRequire(import.meta.url)("./metro.config.js");

const resolved = { type: "sourceFile", filePath: "/resolved.js" };

function resolve(moduleName, platform, originModulePath = "/app/index.js") {
  const context = { originModulePath, resolveRequest: () => resolved };
  return resolver.resolveRequest(context, moduleName, platform).type;
}

test("a native bundle leaves out the browser renderer and zod's translations", () => {
  const zod = "/node_modules/zod/v4/classic/external.js";
  assert.equal(resolve("react-dom", "android"), "empty");
  assert.equal(resolve("react-dom/client", "ios"), "empty");
  assert.equal(resolve("../locales/index.js", "android", zod), "empty");
});

test("a native bundle keeps zod's English messages and other packages' locales", () => {
  const zod = "/node_modules/zod/v4/classic/schemas.js";
  assert.equal(resolve("../locales/en.js", "android", zod), "sourceFile");
  assert.equal(resolve("../locales/index.js", "android", "/node_modules/other/lib/a.js"), "sourceFile");
});

test("the web export keeps the browser renderer", () => {
  assert.equal(resolve("react-dom", "web"), "sourceFile");
});
