import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyExemptions,
  exemptionFiles,
} from "./check-no-comments-exemptions.mjs";

const FONTS = "apps/mobile/src/ui/fonts.js";
const PREVIEW_NAV = "apps/web/src/lib/components/PreviewNavBar.tsx";
const SCHEMA = "packages/backend/convex/schema.ts";

test("flags the deleted fonts.js exemption", () => {
  const { missing, clean } = classifyExemptions([FONTS, SCHEMA], {
    exists: (file) => file !== FONTS,
    violations: new Set([SCHEMA]),
  });
  assert.deepEqual(missing, [FONTS]);
  assert.deepEqual(clean, []);
});

test("flags PreviewNavBar once its banned comments are gone", () => {
  const { missing, clean } = classifyExemptions([PREVIEW_NAV], {
    exists: () => true,
    violations: new Set(),
  });
  assert.deepEqual(missing, []);
  assert.deepEqual(clean, [PREVIEW_NAV]);
});

test("keeps a file that still has a banned comment", () => {
  const { missing, clean } = classifyExemptions([SCHEMA], {
    exists: () => true,
    violations: new Set([SCHEMA]),
  });
  assert.deepEqual(missing, []);
  assert.deepEqual(clean, []);
});

test("reads only the no-comments off override", () => {
  assert.deepEqual(
    exemptionFiles({
      overrides: [
        { files: ["kept.ts"], rules: { "vvedantb/no-comments": "error" } },
        { files: [SCHEMA, FONTS], rules: { "vvedantb/no-comments": "off" } },
      ],
    }),
    [SCHEMA, FONTS],
  );
});
