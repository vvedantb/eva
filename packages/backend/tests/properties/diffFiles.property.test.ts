import { expect, test } from "bun:test";
import fc from "fast-check";
import { buildDiffFileEntries } from "@eva/shared";

const pathArb = fc
  .array(fc.constantFrom("a", "b", "src", "lib", "x.ts", "y.md", "z"), {
    minLength: 1,
    maxLength: 3,
  })
  .map((parts) => parts.join("/"));

const fileArb = fc.record({
  path: pathArb,
  removed: fc.stringMatching(/^[a-z]{0,8}$/),
  added: fc.stringMatching(/^[a-z]{0,8}$/),
});

function patchFor(file: { path: string; removed: string; added: string }): string {
  return [
    `diff --git a/${file.path} b/${file.path}`,
    `--- a/${file.path}`,
    `+++ b/${file.path}`,
    "@@ -1 +1 @@",
    `-${file.removed}`,
    `+${file.added}`,
  ].join("\n");
}

test("145f15ff1: diff entries have unique paths, keep every path, and the first patch for a path wins", () => {
  fc.assert(
    fc.property(fc.array(fileArb, { maxLength: 12 }), (files) => {
      const entries = buildDiffFileEntries(files.map(patchFor).join("\n"));
      const paths = entries.map((entry) => entry.path);
      expect(new Set(paths).size).toBe(paths.length);
      expect(new Set(paths)).toEqual(new Set(files.map((file) => file.path)));
      for (const entry of entries) {
        const first = files.find((file) => file.path === entry.path);
        expect(first === undefined ? undefined : patchFor(first)).toBe(entry.patch);
      }
    }),
  );
});
