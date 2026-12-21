import { describe, expect, test } from "bun:test";
import { placeTaskEvents } from "./taskEvents";

const row = (id: string, at: number) => ({ _id: id, _creationTime: at });
const event = (id: string, at: number) => ({ _id: id, timestamp: at });

describe("task event placement", () => {
  test("each line goes under the last row before it, by time, and ends a bubble run", () => {
    const placed = placeTaskEvents([row("a", 10), row("b", 20), row("c", 30)], [event("mid", 25), event("mid2", 26), event("late", 35)], false);
    expect(placed.afterRow.get("b")?.map((e) => e._id)).toEqual(["mid", "mid2"]);
    expect(placed.afterRow.get("c")?.map((e) => e._id)).toEqual(["late"]);
    expect(placed.breaksBefore).toEqual(new Set(["c"]));
  });

  test("a line older than every loaded row waits until no history is left to load", () => {
    const rows = [row("a", 10)];
    expect(placeTaskEvents(rows, [event("old", 5)], true).leading).toEqual([]);
    expect(placeTaskEvents(rows, [event("old", 5)], false).leading.map((e) => e._id)).toEqual(["old"]);
  });
});

test("a line during Eva's turn goes above her reply, which shows when it finishes", () => {
  const reply = { _id: "reply", _creationTime: 10, role: "assistant", content: "done", finishedAt: 40 };
  const placed = placeTaskEvents([row("a", 10), row("b", 20), reply], [event("mid", 30)], false);
  expect(placed.afterRow.get("b")?.map((e) => e._id)).toEqual(["mid"]);
  expect(placed.breaksBefore).toEqual(new Set(["reply"]));
});
