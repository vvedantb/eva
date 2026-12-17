import { describe, expect, test } from "bun:test";
import { findUpdateFolds, systemLines } from "./teammateMessages";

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

const toTask = (id: string, taskId: string) => ({ _id: id, role: "user", sentViaOrchestrator: true, sentToTask: { taskId } });
const fromTask = (id: string, taskId: string) => ({
  _id: id,
  role: "user",
  sentViaOrchestrator: true,
  coordinatorLink: { direction: "to_coordinator", taskId },
});

describe("system lines", () => {
  test("messages with one task make one line, across the wake they cause; a wake and its quiet reply make one line", () => {
    const lines = systemLines([toTask("s1", "t83"), fromTask("f1", "t83"), wake, toTask("s2", "t83"), quiet, fromTask("f2", "t84")]);
    expect(
      lines.map((line) =>
        line.kind === "conversation"
          ? `${line.opener}:${line.rows.map((row) => row._id).join(",")}`
          : line.kind === "projectUpdate"
            ? `update:${line.updates.map((u) => `${u.update._id}+${u.reply?._id}`).join(",")}`
            : line.row._id,
      ),
    ).toEqual(["messaged:s1,f1,s2", "update:w+q", "fromTask:f2"]);
  });

  test("back-to-back wakes make one project update line", () => {
    const wake2 = { ...wake, _id: "w2" };
    const quiet2 = { ...quiet, _id: "q2" };
    const lines = systemLines([wake, quiet, wake2, quiet2]);
    expect(lines.length).toBe(1);
    expect(lines[0]?.kind === "projectUpdate" && lines[0].updates.map((u) => u.reply?._id)).toEqual(["q", "q2"]);
  });

  test("another line between two messages with one task splits them", () => {
    const lines = systemLines([fromTask("f1", "t83"), sent, fromTask("f2", "t83")]);
    expect(lines.map((line) => line.kind)).toEqual(["conversation", "single", "conversation"]);
  });
});

describe("task threads", () => {
  test("rows about one task group into one thread at its latest row; a quiet reply joins its update's task", () => {
    const taskWake = { _id: "w83", role: "user", sentViaOrchestrator: true, systemSender: { kind: "projectUpdate" as const, taskId: "t83" } };
    const { threads, byLastId, hidden } = findUpdateFolds([
      fromTask("f1", "t83"),
      person,
      taskWake,
      quiet,
      wake,
      sent,
      toTask("s2", "t83"),
    ]);
    expect(threads.get("s2")?.rows.map((row) => row._id)).toEqual(["f1", "w83", "q", "s2"]);
    expect(byLastId.get("s")?.map((row) => row._id)).toEqual(["w", "s"]);
    expect(hidden).toEqual(new Set(["f1", "w83", "q", "w"]));
  });
});
