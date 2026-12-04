import { expect, test } from "bun:test";
import fc from "fast-check";
import { toInternalRepoHref } from "../../../../apps/web/src/lib/utils/repoUrl";

const segmentArb = fc.stringMatching(/^[a-z0-9][a-z0-9_.]{0,11}$/);

test("e08815582: /mcp/... routes are never rewritten into repo--app form", () => {
  fc.assert(
    fc.property(
      fc.array(segmentArb, { minLength: 1, maxLength: 5 }),
      fc.constantFrom("", "?client_id=a&state=b", "#frag", "?x=1#y"),
      (segments, suffix) => {
        const href = `/mcp/${segments.join("/")}${suffix}`;
        expect(toInternalRepoHref(href)).toBe(href);
      },
    ),
  );
});
