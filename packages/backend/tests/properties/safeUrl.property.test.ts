import { expect, test } from "bun:test";
import fc from "fast-check";
import { isInternalAppHref } from "@eva/shared/safeUrl";

const APP_ORIGIN = "https://app.eva.test";

const hrefPiece = fc.constantFrom(
  "/",
  "//",
  "\\",
  "/\\",
  "\t",
  "\n",
  "\r",
  " ",
  "\u0000",
  "\u001f",
  "\u007f",
  "\u0085",
  " ",
  " ",
  "　",
  "／",
  ":",
  "@",
  ".",
  "..",
  "%2f",
  "%5c",
  "?",
  "#",
  "evil.example",
  "javascript:",
  "https:",
  "owner",
  "repo",
  "inbox",
);

const hrefArb = fc.oneof(
  fc.array(hrefPiece, { maxLength: 8 }).map((pieces) => pieces.join("")),
  fc.string({ unit: "binary", maxLength: 20 }),
  fc.webUrl(),
);

test("df9c05671: an href accepted as app-internal always resolves to the app's own origin", () => {
  fc.assert(
    fc.property(hrefArb, (href) => {
      if (!isInternalAppHref(href)) return;
      expect(new URL(href, `${APP_ORIGIN}/owner/repo/inbox`).origin).toBe(APP_ORIGIN);
    }),
    { numRuns: 2000 },
  );
});
