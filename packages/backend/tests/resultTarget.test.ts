import { describe, expect, test } from "bun:test";
import {
  assistantReplyContent,
  delayedPublishFailureError,
  formatDelayedPublishFailureError,
  lastTurnPublishFailure,
  PUBLISH_FAILURE_ALERT_TITLE,
  orphanPlaceholderMessages,
  PUBLISH_FAILURE_MARKER,
  resultTargetMessage,
  selectUsageLimitRetryUserMessage,
} from "../convex/_sessions/resultTarget";

function reply(fields: {
  content?: string;
  isSystemAlert?: boolean;
  isSyntheticTurn?: boolean;
  finishedAt?: number;
  role?: string;
  errorType?: string;
}) {
  return {
    role: fields.role ?? "assistant",
    content: fields.content ?? "",
    isSystemAlert: fields.isSystemAlert,
    isSyntheticTurn: fields.isSyntheticTurn,
    finishedAt: fields.finishedAt,
    errorType: fields.errorType,
  };
}

describe("assistantReplyContent", () => {
  test("uses the result on success", () => {
    expect(
      assistantReplyContent({
        success: true,
        result: "done",
        error: null,
      }),
    ).toBe("done");
  });

  test("falls back when a successful turn produced no text", () => {
    expect(
      assistantReplyContent({
        success: true,
        result: null,
        error: null,
      }),
    ).toBe("I couldn't process your message.");
  });

  test("surfaces the error on failure", () => {
    expect(
      assistantReplyContent({
        success: false,
        result: null,
        error: "sandbox died",
      }),
    ).toBe("Error: sandbox died");
  });

  test("names a full disk and how to fix it, keeping the raw error", () => {
    const error =
      "Agent SDK daemon failed: ENOSPC: no space left on device, write";
    const content = assistantReplyContent({
      success: false,
      result: null,
      error,
    });
    expect(content.startsWith("Error: Sandbox disk is full. Free space")).toBe(
      true,
    );
    expect(content.endsWith(error)).toBe(true);
  });
});

describe("formatDelayedPublishFailureError", () => {
  test.each(["session", "chat", "task"] as const)(
    "the %s lead-in is recognised as a delayed publish failure",
    (scope) => {
      const error = formatDelayedPublishFailureError(
        scope,
        new Error("origin rejected the push"),
      );
      expect(error).toContain(PUBLISH_FAILURE_MARKER);
      expect(error).toContain("origin rejected the push");
      expect(delayedPublishFailureError("saved reply", error)).toBe(error);
    },
  );
});

describe("delayedPublishFailureError", () => {
  test("identifies a publish failure after a result was already saved", () => {
    const error =
      "Session completed locally, but Eva could not publish the branch to GitHub.";
    expect(delayedPublishFailureError("saved reply", error)).toBe(error);
  });

  test("identifies a task/project chat publish failure", () => {
    const error =
      "Chat completed locally, but Eva could not publish the branch to GitHub.";
    expect(delayedPublishFailureError("saved reply", error)).toBe(error);
  });

  test.each([
    [
      "no saved result",
      null,
      "Session completed locally, but Eva could not publish",
    ],
    ["no error", "saved reply", null],
    ["an execution error", "saved reply", "Sandbox command failed"],
  ])("ignores %s", (_label, result, error) => {
    expect(delayedPublishFailureError(result, error)).toBeUndefined();
  });
});

describe("resultTargetMessage", () => {
  test("picks the newest assistant reply", () => {
    const newest = reply({ content: "" });
    const older = reply({ content: "previous answer" });
    expect(resultTargetMessage([newest, older])).toBe(newest);
  });

  test("skips a system alert sitting on top", () => {
    const alert = reply({ content: "Failed to open PR", isSystemAlert: true });
    const target = reply({ content: "" });
    expect(resultTargetMessage([alert, target])).toBe(target);
  });

  test("skips a synthetic turn", () => {
    const synthetic = reply({ isSyntheticTurn: true });
    const target = reply({ content: "" });
    expect(resultTargetMessage([synthetic, target])).toBe(target);
  });

  test("skips user messages", () => {
    const user = reply({ role: "user", content: "do the thing" });
    const target = reply({ content: "" });
    expect(resultTargetMessage([user, target])).toBe(target);
  });

  test("returns nothing when every candidate is disqualified", () => {
    expect(
      resultTargetMessage([
        reply({ isSystemAlert: true }),
        reply({ role: "user" }),
      ]),
    ).toBeUndefined();
  });

  test("returns nothing for an empty history", () => {
    expect(resultTargetMessage([])).toBeUndefined();
  });
});

describe("orphanPlaceholderMessages", () => {
  test("returns the empty unfinished bubble the result did not land on", () => {
    const orphan = reply({ content: "" });
    const target = reply({ content: "" });
    expect(orphanPlaceholderMessages([orphan, target], target)).toEqual([
      orphan,
    ]);
  });

  test("never returns the target itself", () => {
    const target = reply({ content: "" });
    expect(orphanPlaceholderMessages([target], target)).toEqual([]);
  });

  test("keeps a bubble that has content", () => {
    const target = reply({ content: "" });
    const answered = reply({ content: "an earlier answer" });
    expect(orphanPlaceholderMessages([answered, target], target)).toEqual([]);
  });

  test("keeps a bubble that already finished", () => {
    const target = reply({ content: "" });
    const finished = reply({ content: "", finishedAt: 1 });
    expect(orphanPlaceholderMessages([finished, target], target)).toEqual([]);
  });

  test.each([
    ["a system alert", { isSystemAlert: true }],
    ["a synthetic turn", { isSyntheticTurn: true }],
    ["a user message", { role: "user" }],
  ])("keeps %s even when empty", (_label, fields) => {
    const target = reply({ content: "" });
    const other = reply({ ...fields, content: "" });
    expect(orphanPlaceholderMessages([other, target], target)).toEqual([]);
  });

  test("collects every orphan, not just the first", () => {
    const first = reply({ content: "" });
    const second = reply({ content: "" });
    const target = reply({ content: "" });
    expect(orphanPlaceholderMessages([first, second, target], target)).toEqual([
      first,
      second,
    ]);
  });
});

describe("selectUsageLimitRetryUserMessage", () => {
  test("returns the user message after a finished usage-limit reply", () => {
    const user = reply({ role: "user", content: "try again" });
    const assistant = reply({
      content: "rate limited",
      errorType: "rate_limit",
      finishedAt: 1,
    });
    expect(selectUsageLimitRetryUserMessage([assistant, user])).toBe(user);
  });

  test("rejects a missing or unfinished usage-limit reply", () => {
    const user = reply({ role: "user", content: "try again" });
    expect(() => selectUsageLimitRetryUserMessage([user])).toThrow(
      "usage limit",
    );
    expect(() =>
      selectUsageLimitRetryUserMessage([
        reply({ errorType: "rate_limit" }),
        user,
      ]),
    ).toThrow("usage limit");
  });

  test("rejects when there is no user message to restage", () => {
    expect(() =>
      selectUsageLimitRetryUserMessage([
        reply({ errorType: "rate_limit", finishedAt: 1 }),
      ]),
    ).toThrow("No message to retry");
  });
});

describe("lastTurnPublishFailure", () => {
  const alert = {
    role: "assistant",
    content: PUBLISH_FAILURE_ALERT_TITLE,
    isSystemAlert: true,
    errorDetail: "Refusing to publish eva/x: detached",
  };
  const answer = { role: "assistant", content: "Done." };
  const ask = { role: "user", content: "next" };
  const placeholder = { role: "assistant", content: "" };

  test("reports the failure that followed the last reply", () => {
    expect(
      lastTurnPublishFailure([answer, alert, ask, placeholder]),
    ).toBe(alert.errorDetail);
  });

  test("ignores a failure an earlier turn already moved past", () => {
    expect(
      lastTurnPublishFailure([alert, ask, answer, ask, placeholder]),
    ).toBeUndefined();
  });

  test("skips unrelated alerts", () => {
    const paused = { role: "assistant", content: "Sandbox paused", isSystemAlert: true };
    expect(lastTurnPublishFailure([answer, alert, paused, ask])).toBe(
      alert.errorDetail,
    );
  });
});
