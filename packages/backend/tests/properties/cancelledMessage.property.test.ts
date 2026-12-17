import { expect, test } from "bun:test";
import fc from "fast-check";
import { cancelledMessageOutcome } from "../../convex/_chat/cancelledMessage";

const maybeText = fc.option(fc.string({ maxLength: 40 }), { nil: undefined });
const activityArb = fc.option(
  fc.oneof(
    fc.constant("[]"),
    fc.constant("  "),
    fc.constant('[{"tool":"Read"}]'),
    fc.string({ maxLength: 20 }),
  ),
  { nil: undefined },
);

const messageArb = fc.record({
  role: fc.constant("assistant"),
  content: maybeText,
  activityLog: activityArb,
});

const streamingArb = fc.option(
  fc.record({ currentContent: maybeText, currentActivity: activityArb }),
  { nil: null },
);

test("c94e2d602: stopping a turn never discards streamed reply text or committed content", () => {
  fc.assert(
    fc.property(messageArb, streamingArb, (message, streaming) => {
      const outcome = cancelledMessageOutcome(message, streaming);
      const streamed = streaming?.currentContent?.trim() ?? "";
      if (message.content) {
        expect(outcome.kind).toBe("patch");
        if (outcome.kind === "patch") {
          expect(outcome.content).toBeUndefined();
        }
        return;
      }
      if (streamed) {
        expect(outcome).toMatchObject({ kind: "patch", content: streamed });
        return;
      }
      if (outcome.kind === "patch") {
        expect(outcome.content).toBeUndefined();
      }
    }),
  );
});
