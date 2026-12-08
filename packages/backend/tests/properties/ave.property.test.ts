import { expect, test } from "bun:test";
import fc from "fast-check";
import { splitAveFollowUps } from "@eva/shared/ave";
import { findStreamingTargetMessage } from "@eva/shared";

const messageArb = fc.record(
  {
    role: fc.constantFrom("user", "assistant"),
    content: fc.constantFrom("", "hi", "done"),
    isSystemAlert: fc.boolean(),
    orchestratorNotification: fc.boolean(),
    finishedAt: fc.nat(),
  },
  { requiredKeys: ["role", "content"] },
);

const messagesArb = fc
  .array(messageArb, { maxLength: 12 })
  .map((messages) => messages.map((message, index) => ({ ...message, _id: `m${index}` })));

test("f1b163da1: while Ave runs, no user message sent mid-run renders under the in-flight reply", () => {
  fc.assert(
    fc.property(messagesArb, (messages) => {
      const { transcript } = splitAveFollowUps(messages, true);
      const inFlight = findStreamingTargetMessage(messages);
      if (inFlight === undefined) return;
      const after = transcript.slice(transcript.indexOf(inFlight) + 1);
      expect(
        after.some((message) => message.role === "user" && message.isSystemAlert !== true && message.orchestratorNotification !== true),
      ).toBe(false);
    }),
  );
});

test("f1b163da1: splitting loses and duplicates nothing and keeps transcript order", () => {
  fc.assert(
    fc.property(messagesArb, fc.boolean(), (messages, isExecuting) => {
      const { transcript, followUps } = splitAveFollowUps(messages, isExecuting);
      expect(messages.filter((message) => transcript.includes(message))).toEqual(transcript);
      const heldIds = followUps.map((followUp) => followUp.id);
      expect([...transcript.map((message) => message._id), ...heldIds].toSorted()).toEqual(messages.map((message) => message._id).toSorted());
      if (!isExecuting) expect(followUps).toEqual([]);
    }),
  );
});
