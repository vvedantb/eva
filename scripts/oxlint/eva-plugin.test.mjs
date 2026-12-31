import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const plugin = resolve(import.meta.dirname, "eva-plugin.mjs");
const oxlint = resolve(import.meta.dirname, "../../node_modules/oxlint/bin/oxlint");

function lint(rule, source) {
  const dir = mkdtempSync(join(tmpdir(), "eva-plugin-"));
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [{ name: "eva", specifier: plugin }],
      rules: { [`eva/${rule}`]: "error" },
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
const pickerRule = "no-live-picker-query";

test("flags an await in a loader", () => {
  const output = lint(
    rule,
    "export const Route = r({ loader: ({ context }) => { return (async () => 1)(); }, beforeLoad: function () { const x = 1; return x; } });\n" +
      "export const Bad = r({ loader: async ({ context }) => { await context.read(); } });\n",
  );
  assert.match(output, new RegExp(rule));
});

test("flags an await in beforeLoad", () => {
  const output = lint(
    rule,
    "export const Route = r({ beforeLoad: async function () { await read(); } });\n",
  );
  assert.match(output, new RegExp(rule));
});

test("passes a synchronous loader and an await in a component", () => {
  const output = lint(
    rule,
    "export const Route = r({ loader: ({ params }) => { if (!params.id) throw redirect({ to: '/' }); return { id: params.id }; }, beforeLoad: () => undefined, component: Page });\n" +
      "async function Page() { await read(); }\n" +
      "export const other = { handler: async () => { await read(); } };\n",
  );
  assert.doesNotMatch(output, new RegExp(rule));
});

test("flags a live subscription to a picker list", () => {
  for (const query of ["sessions.listTags", "mentions.listData", "repoSkills.listForPicker"]) {
    assert.match(lint(pickerRule, `useQuery(api.${query}, { repoId });\n`), new RegExp(pickerRule));
  }
});

test("passes a one-time read of a picker list and other live queries", () => {
  const output = lint(pickerRule, "client.query(api.sessions.listTags, { repoId });\nuseQuery(api.sessions.list, {});\n");
  assert.doesNotMatch(output, new RegExp(pickerRule));
});

test("flags a session opened by repo access alone", () => {
  const sessionRule = "no-repo-access-for-session";
  assert.match(lint(sessionRule, "hasRepoAccess(db, context.session.repoId, userId);\n"), new RegExp(sessionRule));
  assert.match(lint(sessionRule, "hasRepoAccess(ctx.db, chat.repoId, ctx.userId);\n"), new RegExp(sessionRule));
  assert.equal(lint(sessionRule, "hasRepoAccess(ctx.db, project.repoId, ctx.userId);\n"), "");
});

test("flags Tabler imports and passes our own icons", () => {
  assert.match(lint("own-icons", 'import { IconCheck } from "@tabler/icons-react";\nexport const icon = IconCheck;\n'), /own-icons/);
  assert.equal(lint("own-icons", 'import { IconCheck } from "@vvedantb/ui/icons";\nexport const icon = IconCheck;\n'), "");
});
