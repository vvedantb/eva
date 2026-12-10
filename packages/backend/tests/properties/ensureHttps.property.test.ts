import { expect, test } from "bun:test";
import fc from "fast-check";
import { ensureHttps } from "../../../../apps/web/src/lib/utils/ensureHttps";

const urlArb = fc.oneof(
  fc.webUrl(),
  fc.string(),
  fc
    .tuple(
      fc.constantFrom("javascript:", "JavaScript:", " javascript:", "data:", "vbscript:", "file:", "blob:", "http:", "https:", "ftp:", "about:"),
      fc.constantFrom("", "//", "///"),
      fc.string({ maxLength: 20 }),
    )
    .map(([scheme, slashes, rest]) => `${scheme}${slashes}${rest}`),
);

test("df9c05671: ensureHttps only ever yields an https URL or about:blank", () => {
  fc.assert(
    fc.property(urlArb, (url) => {
      const out = ensureHttps(url);
      if (out === "about:blank") return;
      expect(new URL(out).protocol).toBe("https:");
    }),
    { numRuns: 1000 },
  );
});

test("df9c05671: ensureHttps is idempotent", () => {
  fc.assert(
    fc.property(urlArb, (url) => {
      const once = ensureHttps(url);
      expect(ensureHttps(once)).toBe(once);
    }),
    { numRuns: 1000 },
  );
});
