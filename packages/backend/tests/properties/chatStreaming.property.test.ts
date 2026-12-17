import { expect, test } from "bun:test";
import fc from "fast-check";
import { findStreamingTargetMessage } from "@eva/shared";

type Message = {
  id: number;
  role: string;
  content: string;
  isSystemAlert?: boolean;
  finishedAt?: number;
};

const messageArb = fc.record(
  {
    role: fc.constantFrom("user", "assistant"),
    content: fc.constantFrom("", "hi", "done"),
    isSystemAlert: fc.boolean(),
    finishedAt: fc.integer({ min: 1, max: 10 }),
  },
  { requiredKeys: ["role", "content"] },
);

function numbered(raw: ReadonlyArray<Omit<Message, "id">>, offset: number): Message[] {
  return raw.map((message, index) => ({ ...message, id: offset + index }));
}

test("33a4e8cee: once an unfinished assistant turn owns the stream, newer messages never take it over", () => {
  fc.assert(
    fc.property(
      fc.array(messageArb, { maxLength: 8 }),
      fc.array(messageArb, { maxLength: 8 }),
      (olderRaw, newerRaw) => {
        const older = numbered([...olderRaw, { role: "assistant", content: "" }], 0);
        const newer = numbered(newerRaw, older.length);
        const target = findStreamingTargetMessage(older);
        expect(target).toBeDefined();
        expect(findStreamingTargetMessage([...older, ...newer])?.id).toBe(target?.id);
      },
    ),
  );
});
