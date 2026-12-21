import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { exemptionFiles } from "./check-no-comments-exemptions.mjs";

const SCHEMA = "packages/backend/convex/schema.ts";

test("flags an override that turns the rule off or down to warn", () => {
  assert.deepEqual(
    exemptionFiles({
      overrides: [
        { files: ["kept.ts"], rules: { "vvedantb/no-comments": "error" } },
        { files: ["other.ts"], rules: { "no-console": "off" } },
        { files: [SCHEMA], rules: { "vvedantb/no-comments": "off" } },
        { files: ["warned.ts"], rules: { "vvedantb/no-comments": "warn" } },
      ],
    }),
    [SCHEMA, "warned.ts"],
  );
});

test("the repo config exempts no file", () => {
  const config = JSON.parse(
    readFileSync(new URL("../.oxlintrc.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(exemptionFiles(config), []);
});
