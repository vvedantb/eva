import { expect, test } from "bun:test";
import fc from "fast-check";
import { appTabNameError, RESERVED_APP_TAB_SLUGS, SANDBOX_TABS, slugifyAppTabName } from "@eva/shared/appTabSlug";

const padArb = fc.constantFrom("", " ", "  ", "-", "_", "!", " / ");

function randomCase(word: string, flips: boolean[]): string {
  return word
    .split("")
    .map((char, index) => (flips[index % Math.max(flips.length, 1)] ? char.toUpperCase() : char))
    .join("");
}

const builtinNameArb = fc
  .tuple(padArb, fc.constantFrom(...SANDBOX_TABS), fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }), padArb)
  .map(([before, tab, flips, after]) => ({ tab, name: `${before}${randomCase(tab, flips)}${after}` }));

test("61437f844: a custom tab named after any built-in sandbox tab is rejected as reserved", () => {
  fc.assert(
    fc.property(builtinNameArb, fc.uniqueArray(fc.stringMatching(/^[a-z0-9-]{1,10}$/)), ({ tab, name }, taken) => {
      expect(slugifyAppTabName(name)).toBe(tab);
      expect(RESERVED_APP_TAB_SLUGS.has(slugifyAppTabName(name))).toBe(true);
      expect(appTabNameError(name, new Set(taken))).not.toBeNull();
    }),
  );
});

test("61437f844: slugs are lowercase hyphenated words and slugifying is idempotent", () => {
  fc.assert(
    fc.property(fc.string(), (name) => {
      const slug = slugifyAppTabName(name);
      expect(slug).toMatch(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/);
      expect(slugifyAppTabName(slug)).toBe(slug);
    }),
  );
});
