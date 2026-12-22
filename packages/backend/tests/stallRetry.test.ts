import { describe, expect, test } from "bun:test";
import {
  STALL_ALERT_TEXT,
  STALL_CONTINUE_PROMPT,
  countStallAlertsAfterLastUser,
  stallRetryPrompt,
} from "../convex/_chat/stallRetry";

const user = { role: "user", content: "list the 38 task names" };
const stall = {
  role: "assistant",
  content: STALL_ALERT_TEXT,
  isSystemAlert: true,
};
const placeholder = { role: "assistant", content: "" };
const salvaged = {
  role: "assistant",
  content: "Dispatching stage 1.",
  activityLog: "read packages/app/src/foo.ts",
};
const midTurnAlert = {
  role: "assistant",
  content: "Failed to create task PR",
  activityLog: "grep -rn TaskEventLines apps/web",
  isSystemAlert: true,
};

const live = { sandboxStopped: false, hasActiveWorkflow: false };

describe("stallRetryPrompt", () => {
  test("replays the prompt of the first empty stall", () => {
    expect(stallRetryPrompt([stall, placeholder, user], live)).toEqual({
      prompt: user.content,
      resumes: false,
    });
  });

  test("resumes a stall that already did work with a continue prompt", () => {
    expect(stallRetryPrompt([stall, salvaged, user], live)).toEqual({
      prompt: STALL_CONTINUE_PROMPT,
      resumes: true,
    });
  });

  test("resumes when a mid-turn alert holds the turn's activity (task #126, 18 Dec 2026)", () => {
    expect(stallRetryPrompt([stall, midTurnAlert, placeholder, user], live)).toEqual({
      prompt: STALL_CONTINUE_PROMPT,
      resumes: true,
    });
  });

  test("does not retry before the stall alert exists", () => {
    expect(stallRetryPrompt([placeholder, user], live)).toBeNull();
  });

  test("does not loop when that retry also stalls", () => {
    expect(stallRetryPrompt([stall, salvaged, stall, user], live)).toBeNull();
  });

  test("does not retry when the VM itself is gone", () => {
    expect(
      stallRetryPrompt([stall, user], { ...live, sandboxStopped: true }),
    ).toBeNull();
  });

  test("does not steal a follow-up the queue already started", () => {
    expect(
      stallRetryPrompt([stall, user], { ...live, hasActiveWorkflow: true }),
    ).toBeNull();
  });

  test("does not invent a prompt when there is no user message", () => {
    expect(stallRetryPrompt([stall], live)).toBeNull();
  });
});

describe("countStallAlertsAfterLastUser", () => {
  test("ignores an empty leftover placeholder above the stall", () => {
    expect(countStallAlertsAfterLastUser([placeholder, stall, user])).toEqual({
      stallAlertsAfterLastUser: 1,
      lastUserContent: user.content,
      hadOutput: false,
    });
  });

  test("counts the first stall so the second failure stops", () => {
    expect(countStallAlertsAfterLastUser([stall, stall, user])).toEqual({
      stallAlertsAfterLastUser: 2,
      lastUserContent: user.content,
      hadOutput: false,
    });
  });
});
