import { expect, test } from "bun:test";
import fc from "fast-check";
import { getSessionReadOnlyMessage } from "@eva/shared";

test("178675eb7: a session shows a read-only banner exactly when it is archived, whatever its PR state", () => {
  fc.assert(
    fc.property(
      fc.boolean(),
      fc.option(fc.constantFrom("draft", "open", "merged", "closed"), { nil: undefined }),
      (isArchived, prState) => {
        const message = getSessionReadOnlyMessage({ isArchived, prState });
        expect(message !== undefined).toBe(isArchived);
      },
    ),
  );
});
