import { expect, test } from "bun:test";
import { findMidTurnSends, placeTurnNotes, sendsDuring } from "./messagingChat";

const note = (detail: string) => ({ type: "response", status: "complete", detail });
const steer = (detail: string) => ({ type: "steer", status: "complete", detail });
const run = { type: "bash", status: "complete" };
const texts = (notes: ReturnType<typeof placeTurnNotes>["rest"] | undefined) =>
  notes?.map((entry) => (entry.kind === "note" ? entry.text : "question"));

test("notes sit on the side of a message where the agent read it", () => {
  const sends = [
    { id: "a", content: "also rename it" },
    { id: "b", content: "and test it" },
    { id: "c", content: "one more" },
  ];
  const placed = placeTurnNotes(
    [note("Looking"), run, steer("also rename it\n\nand test it"), note("Renaming"), steer("one more"), note("Last bit")],
    sends,
  );
  expect(texts(placed.before.get("a"))).toEqual(["Looking"]);
  expect(placed.before.has("b")).toBe(false);
  expect(texts(placed.before.get("c"))).toEqual(["Renaming"]);
  expect(texts(placed.rest)).toEqual(["Last bit"]);
});

test("a message the agent has not read stays under every note so far", () => {
  const placed = placeTurnNotes([note("Looking"), run, note("Found it")], [{ id: "a", content: "wait" }]);
  expect(texts(placed.before.get("a"))).toEqual(["Looking", "Found it"]);
  expect(placed.rest).toEqual([]);
});

test("a subagent's text is not a note", () => {
  expect(placeTurnNotes([{ ...note("inner"), parentToolUseId: "agent" }], []).rest).toEqual([]);
});

test("only people's messages sent after the reply began count as mid-turn", () => {
  const row = (_id: string, _creationTime: number, role: string, extra = {}) => ({ _id, _creationTime, role, content: _id, ...extra });
  const midTurn = findMidTurnSends([
    row("ask", 1, "user"),
    row("extra", 3, "user"),
    row("ci", 4, "user", { systemSender: { kind: "prCheck" } }),
    row("reply", 2, "assistant"),
  ]);
  expect(sendsDuring(midTurn, "reply")).toEqual([{ id: "extra", content: "extra" }]);
  expect(midTurn.replyOf.has("ask")).toBe(false);
});
