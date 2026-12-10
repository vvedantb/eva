import { describe, expect, test } from "bun:test";
import { findSystemLineGroups, systemLineLabel } from "./coordinatorExchange";

const wake = { _id: "w", role: "user", systemSender: { kind: "projectUpdate" } };
const quiet = { _id: "q", role: "assistant", quietReply: true };
const reply = { _id: "r", role: "assistant" };
const person = { _id: "p", role: "user" };

describe("quiet wake replies", () => {
  test("a quiet reply folds into its wake-up's Project update line", () => {
    const { byLastId, hidden } = findSystemLineGroups([wake, quiet], {
      breaksBefore: new Set<string>(),
    });
    const group = byLastId.get("q");
    expect(hidden).toEqual(new Set(["w"]));
    expect(group?.messages.map((row) => row._id)).toEqual(["w", "q"]);
    expect(group && systemLineLabel(group, [])).toBe("Project update");
  });

  test("a full reply and a person's message keep their own rows", () => {
    const { byLastId, hidden } = findSystemLineGroups(
      [wake, reply, person, quiet],
      { breaksBefore: new Set(["q"]) },
    );
    expect(hidden.size).toBe(0);
    expect([...byLastId.keys()]).toEqual(["q"]);
    const alone = byLastId.get("q");
    expect(alone && systemLineLabel(alone, [])).toBe("Project update");
  });
});
