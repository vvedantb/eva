import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const plugin = resolve(import.meta.dirname, "eva-plugin.mjs");
const oxlint = resolve(import.meta.dirname, "../../node_modules/oxlint/bin/oxlint");

function lint(source) {
  const dir = mkdtempSync(join(tmpdir(), "no-async-route-loader-"));
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [{ name: "eva", specifier: plugin }],
      rules: { "eva/no-async-route-loader": "error" },
    }),
  );
  writeFileSync(join(dir, "route.tsx"), source);
  try {
    execFileSync(process.execPath, [oxlint, "-c", join(dir, "config.json"), join(dir, "route.tsx")], {
      encoding: "utf8",
      stdio: "pipe",
    });
    return "";
  } catch (error) {
    if (error.status !== 1) throw error;
    return `${error.stdout}${error.stderr}`;
  }
}

const rule = "no-async-route-loader";

test("flags an await in a loader", () => {
  const output = lint(
    "export const Route = r({ loader: ({ context }) => { return (async () => 1)(); }, beforeLoad: function () { const x = 1; return x; } });\n" +
      "export const Bad = r({ loader: async ({ context }) => { await context.read(); } });\n",
  );
  assert.match(output, new RegExp(rule));
});

test("flags an await in beforeLoad", () => {
  const output = lint(
    "export const Route = r({ beforeLoad: async function () { await read(); } });\n",
  );
  assert.match(output, new RegExp(rule));
});

test("passes a synchronous loader and an await in a component", () => {
  const output = lint(
    "export const Route = r({ loader: ({ params }) => { if (!params.id) throw redirect({ to: '/' }); return { id: params.id }; }, beforeLoad: () => undefined, component: Page });\n" +
      "async function Page() { await read(); }\n" +
      "export const other = { handler: async () => { await read(); } };\n",
  );
  assert.doesNotMatch(output, new RegExp(rule));
});
