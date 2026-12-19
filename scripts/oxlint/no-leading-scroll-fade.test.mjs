import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const plugin = resolve(import.meta.dirname, "eva-plugin.mjs");
const oxlint = resolve(import.meta.dirname, "../../node_modules/.bin/oxlint");
const rule = "no-leading-scroll-fade";

function lint(source) {
  const dir = mkdtempSync(join(tmpdir(), `${rule}-`));
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [{ name: "eva", specifier: plugin }],
      rules: { [`eva/${rule}`]: "error" },
    }),
  );
  writeFileSync(join(dir, "panel.tsx"), source);
  try {
    execFileSync(oxlint, ["-c", join(dir, "config.json"), join(dir, "panel.tsx")], {
      encoding: "utf8",
      stdio: "pipe",
    });
    return "";
  } catch (error) {
    return `${error.stdout}${error.stderr}`;
  }
}

test("flags scroll-fade in a className", () => {
  const output = lint(
    'export const A = () => <div className="scrollbar scroll-fade overflow-y-auto" />;\n',
  );
  assert.match(output, new RegExp(rule));
});

test("flags scroll-fade-x in cn() and a template literal", () => {
  assert.match(lint('export const a = cn("flex", "scroll-fade-x");\n'), new RegExp(rule));
  assert.match(lint("export const a = `flex scroll-fade-x ${b}`;\n"), new RegExp(rule));
});

test("passes the trailing-only fades", () => {
  const output = lint(
    'export const A = () => <div className="scrollbar scroll-fade-end overflow-y-auto" />;\n' +
      'export const b = cn("flex", "scroll-fade-x-end");\n',
  );
  assert.doesNotMatch(output, new RegExp(rule));
});
