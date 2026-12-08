import { expect, test } from "bun:test";
import fc from "fast-check";
import { settledPrLabel } from "@eva/shared";

test("the Mark as Done bar shows exactly when a live session's PRs are merged or closed", () => {
  fc.assert(
    fc.property(
      fc.boolean(),
      fc.option(fc.constantFrom("draft", "open", "merged", "closed"), { nil: undefined }),
      (archived, prState) => {
        const label = settledPrLabel({ archived, prState });
        expect(label !== undefined).toBe(!archived && (prState === "merged" || prState === "closed"));
      },
    ),
  );
});
