import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  delayedPublishFailureError,
  formatDelayedPublishFailureError,
  type PublishFailureScope,
} from "../../convex/_sessions/resultTarget";

const scope = fc.constantFrom<PublishFailureScope>("session", "chat", "task");
const cause = fc.oneof(
  fc.string().map((message) => new Error(message)),
  fc.string(),
);

test("60a9b977a: a delayed publish failure after a saved reply is always isolated, for every chat surface", () => {
  fc.assert(
    fc.property(scope, cause, fc.string(), (surface, failure, savedReply) => {
      const error = formatDelayedPublishFailureError(surface, failure);
      expect(delayedPublishFailureError(savedReply, error)).toBe(error);
    }),
  );
});

test("60a9b977a: without a saved reply or a publish failure nothing is treated as delayed", () => {
  fc.assert(
    fc.property(scope, cause, fc.option(fc.string(), { nil: null }), (surface, failure, savedReply) => {
      const error = formatDelayedPublishFailureError(surface, failure);
      expect(delayedPublishFailureError(null, error)).toBeUndefined();
      expect(delayedPublishFailureError(savedReply, null)).toBeUndefined();
    }),
  );
});
