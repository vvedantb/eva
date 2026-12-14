import { describe, expect, test } from "bun:test";
import { findUpdateFolds } from "./teammateMessages";

const wake = { _id: "w", role: "user", sentViaOrchestrator: true, systemSender: { kind: "projectUpdate" as const } };
const sent = { _id: "s", role: "user", sentViaOrchestrator: true };
const quiet = { _id: "q", role: "assistant", quietReply: true };
const reply = { _id: "r", role: "assistant" };
const person = { _id: "p", role: "user" };
const failure = { _id: "f", role: "assistant", quietReply: true, errorType: "unknown" };
const alert = { _id: "a", role: "assistant", isSystemAlert: true };

describe("update folds", () => {
  test("every automatic line between two person messages folds into one row", () => {
    const { byLastId, hidden } = findUpdateFolds([person, sent, wake, quiet, person]);
    expect(hidden).toEqual(new Set(["s", "w"]));
    expect(byLastId.get("q")?.map((row) => row._id)).toEqual(["s", "w", "q"]);
  });

  test("full replies, failures and alerts stay visible and end the run", () => {
    const { byLastId, hidden } = findUpdateFolds([sent, reply, wake, failure, quiet, alert]);
    expect(byLastId.size).toBe(0);
    expect(hidden.size).toBe(0);
  });
});
