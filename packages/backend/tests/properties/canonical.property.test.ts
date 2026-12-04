import { expect, test } from "bun:test";
import fc from "fast-check";
import { applyCanonicalEvents } from "../../callback-src/parse/canonical.js";
import { callbackState, resetStateForTests } from "../../callback-src/runtime/state.js";
import type { CanonicalEvent } from "../../callback-src/types.js";

const delta = fc.stringMatching(/^[a-z .,]{1,12}$/);
const block = fc.record({
  whole: fc.boolean(),
  deltas: fc.array(delta, { minLength: 1, maxLength: 3 }),
});
const message = fc.array(block, { minLength: 1, maxLength: 3 });
const transcript = fc.array(message, { minLength: 1, maxLength: 4 });

test("64dd34880: consecutive assistant text blocks are separated by a paragraph break, never clumped", () => {
  fc.assert(
    fc.property(transcript, (messages) => {
      resetStateForTests();
      const events: CanonicalEvent[] = [];
      const blockTexts: string[] = [];
      messages.forEach((blocks, messageIndex) => {
        events.push({ kind: "mark_message_start" });
        blocks.forEach((current, blockIndex) => {
          const parts =
            messageIndex === 0 && blockIndex === 0
              ? [`A${current.deltas[0]}`, ...current.deltas.slice(1)]
              : current.deltas;
          blockTexts.push(parts.join(""));
          if (blockIndex > 0) events.push({ kind: "mark_text_block_start" });
          if (current.whole) {
            events.push({ kind: "append_text", text: parts.join("") });
          } else {
            for (const text of parts) events.push({ kind: "stream_text_delta", text });
          }
        });
      });
      applyCanonicalEvents(events);
      expect(callbackState.currentStreamedContent).toBe(blockTexts.join("\n\n"));
      resetStateForTests();
    }),
  );
});
