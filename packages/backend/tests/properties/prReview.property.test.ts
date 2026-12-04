import { expect, test } from "bun:test";
import fc from "fast-check";
import { headerBlocker, mergeBlocker } from "@eva/shared";
import { overview } from "../../../../apps/web/src/lib/components/reviews/_components/prOverviewFixture";

const overviewArb = fc
  .record({
    status: fc.constantFrom<"open" | "closed" | "merged">("open", "closed", "merged"),
    draft: fc.boolean(),
    mergeable: fc.constantFrom<boolean | null>(true, false, null),
    mergeableState: fc.constantFrom("clean", "dirty", "blocked", "behind", "unstable", "unknown", "has_hooks"),
    number: fc.integer({ min: 1, max: 9999 }),
  })
  .map((fields) => overview(fields));

test("3f09ea8c1: the header never badges draft or mergeability-checking, and otherwise shows exactly the merge blocker", () => {
  fc.assert(
    fc.property(overviewArb, (pr) => {
      const header = headerBlocker(pr);
      const blocker = mergeBlocker(pr);
      if (header === null) {
        expect(blocker === null || blocker.kind === "draft" || blocker.kind === "checking").toBe(true);
        return;
      }
      expect(header.kind === "draft" || header.kind === "checking").toBe(false);
      expect(header).toEqual(blocker);
    }),
  );
});
