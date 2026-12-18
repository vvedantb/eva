import { describe, expect, test } from "bun:test";
import { visibleChatMessages } from "./chatRows";
import { findUpdateFolds, isAutomaticSend, isSystemSentMessage, systemLines } from "./teammateMessages";

const sent = { _id: "s", role: "user", sentViaOrchestrator: true };
const reply = { _id: "r", role: "assistant" };
const person = { _id: "p", role: "user" };
const failure = { _id: "f", role: "assistant", errorType: "unknown" };
const alert = { _id: "a", role: "assistant", isSystemAlert: true };

const toTask = (id: string, taskId: string) => ({ _id: id, role: "user", sentViaOrchestrator: true, sentToTask: { taskId } });
const fromTask = (id: string, taskId: string) => ({
  _id: id,
  role: "user",
  sentViaOrchestrator: true,
  coordinatorLink: { direction: "to_coordinator", taskId },
});

describe("project updates", () => {
  test("the wake prompt never draws; Eva's reply to it stays a normal message", () => {
    const wake = {
      _id: "w",
      role: "user",
      content: "[project-update] …",
      sentViaOrchestrator: true,
      systemSender: { kind: "projectUpdate" as const },
    };
    const answer = { ...reply, content: "Merged #12." };
    const visible = visibleChatMessages([{ ...person, content: "hi" }, wake, answer], false);
    expect(visible.map((row) => row._id)).toEqual(["p", "r"]);
    const { byLastId, hidden } = findUpdateFolds(visible);
    expect(byLastId.size).toBe(0);
    expect(hidden.size).toBe(0);
  });
});

describe("update folds", () => {
  test("every automatic line between two person messages folds into one row", () => {
    const { byLastId, hidden } = findUpdateFolds([person, sent, { ...sent, _id: "s2" }, person]);
    expect(hidden).toEqual(new Set(["s"]));
    expect(byLastId.get("s2")?.map((row) => row._id)).toEqual(["s", "s2"]);
  });

  test("full replies, failures and alerts stay visible and end the run", () => {
    const { byLastId, hidden } = findUpdateFolds([sent, reply, sent, failure, alert]);
    expect(byLastId.size).toBe(0);
    expect(hidden.size).toBe(0);
  });
});

describe("system lines", () => {
  test("consecutive messages with one task make one line", () => {
    const lines = systemLines([toTask("s1", "t83"), fromTask("f1", "t83"), toTask("s2", "t83"), fromTask("f2", "t84")]);
    expect(
      lines.map((line) =>
        line.kind === "conversation" ? `${line.opener}:${line.rows.map((row) => row._id).join(",")}` : line.row._id,
      ),
    ).toEqual(["messaged:s1,f1,s2", "fromTask:f2"]);
  });

  test("another line between two messages with one task splits them", () => {
    const lines = systemLines([fromTask("f1", "t83"), sent, fromTask("f2", "t83")]);
    expect(lines.map((line) => line.kind)).toEqual(["conversation", "single", "conversation"]);
  });
});

describe("task threads", () => {
  test("rows about one task group into one thread at its latest row", () => {
    const { threads, byLastId, hidden } = findUpdateFolds([fromTask("f1", "t83"), person, sent, toTask("s2", "t83")]);
    expect(threads.get("s2")?.rows.map((row) => row._id)).toEqual(["f1", "s2"]);
    expect(byLastId.size).toBe(0);
    expect(hidden).toEqual(new Set(["f1"]));
  });
});

describe("automatic sends", () => {
  test("any stored sender marks a send as automatic; a typed message is not", () => {
    expect(isAutomaticSend({})).toBe(false);
    expect(isAutomaticSend({ sentViaOrchestrator: true })).toBe(true);
    expect(isAutomaticSend({ systemSender: { kind: "prCheck" } })).toBe(true);
    expect(isAutomaticSend({ systemSender: { kind: "automation", name: "Nightly" } })).toBe(true);
    expect(isAutomaticSend({ coordinatorLink: { direction: "to_coordinator" } })).toBe(true);
  });

  test("a user row with only a system sender shows as a system line, not the person's message", () => {
    expect(isSystemSentMessage({ role: "user", systemSender: { kind: "prCheck" } })).toBe(true);
    expect(isSystemSentMessage({ role: "user" })).toBe(false);
  });
});
