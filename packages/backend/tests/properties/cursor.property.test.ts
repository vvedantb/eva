import { expect, test } from "bun:test";
import fc from "fast-check";
import { cursorParseLine } from "../../callback-src/providers/cursor";
import { applyCanonicalEvents } from "../../callback-src/parse/canonical";
import { callbackState, resetStateForTests } from "../../callback-src/runtime/state";

const fragmentArb = fc.string({ minLength: 1, maxLength: 12 }).filter((text) => !text.includes("\n"));

test("78c42279b: streaming Cursor text deltas never add line breaks or characters the model did not send", () => {
  fc.assert(
    fc.property(fc.array(fragmentArb, { minLength: 1, maxLength: 12 }), (fragments) => {
      resetStateForTests();
      for (const text of fragments) {
        applyCanonicalEvents(
          cursorParseLine({ type: "assistant", message: { content: [{ type: "text", text }] } }),
        );
      }
      expect(callbackState.currentStreamedContent.includes("\n")).toBe(false);
      expect(callbackState.currentStreamedContent.length).toBeLessThanOrEqual(fragments.join("").length);
    }),
  );
});
