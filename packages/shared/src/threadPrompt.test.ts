import { describe, expect, test } from "bun:test";
import {
  THREAD_PROMPT_MAX_REPLIES,
  threadPrompt,
  type ThreadPost,
} from "./threadPrompt";
import { SHORT_REPLY_RULE } from "./shortReplyRule";

const at = Date.UTC(2026, 11, 16, 9, 0);

function post(name: string, minutes: number, text: string): ThreadPost {
  return {
    author: { kind: "person", name },
    at: at + minutes * 60_000,
    text,
    attachments: [],
  };
}

const root: ThreadPost = {
  ...post("Ruth Lee", 0, "Make the Send button blue."),
  attachments: ["send-button.png"],
};
const replies = [
  post("Sam Patel", 5, "Blue clashes with the new theme. Green?"),
  post("Ruth Lee", 9, "@Ann what do you think?"),
  post("Ann Cole", 12, "Green. Ruth and Sam agree, so green it is."),
];
const ask = post("Sam Patel", 15, "@Eva go ahead");

describe("threadPrompt", () => {
  test("holds the whole thread in order, with names, times and files", () => {
    const prompt = threadPrompt({
      surface: "session",
      root,
      repliesBeforeAsk: replies,
      ask,
      work: [],
    });
    const order = [
      "Make the Send button blue.",
      "Blue clashes with the new theme. Green?",
      "@Ann what do you think?",
      "Green. Ruth and Sam agree, so green it is.",
      "@Eva go ahead",
    ].map((text) => prompt.indexOf(text));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(prompt).toContain("[reply 3] Ann Cole, 2026-12-16 09:12 UTC:");
    expect(prompt).toContain("Attachments: send-button.png");
    expect(prompt).toContain("not on what the root message asked");
    expect(prompt).toContain("When you act, say what you are doing");
    expect(prompt).toContain("do not act. Ask in this thread");
    expect(prompt).not.toContain("If people disagree with a change");
  });

  test("a question to Eva gets her view in the thread, not an action", () => {
    const prompt = threadPrompt({
      surface: "coordinator",
      root,
      repliesBeforeAsk: replies,
      ask: post("Ruth Lee", 20, "@Eva thoughts on this?"),
      work: [],
    });
    expect(prompt).toContain("[asks you] Ruth Lee, 2026-12-16 09:20 UTC:\n> @Eva thoughts on this?");
    expect(prompt).toContain("answer with your opinion in this thread");
    expect(prompt).toContain("do not create or message tasks, change code or revert anything");
    expect(prompt).toContain("Act only when the thread asks you to do something");
    expect(prompt.indexOf("answer with your opinion")).toBeLessThan(
      prompt.indexOf("When you act"),
    );
    expect(prompt.trimEnd().endsWith(SHORT_REPLY_RULE)).toBe(true);
  });

  test("keeps the newest replies of a long thread and counts the rest", () => {
    const many = Array.from(
      { length: THREAD_PROMPT_MAX_REPLIES + 4 },
      (_, index) => post("Sam Patel", index + 1, `note ${index + 1}.`),
    );
    const prompt = threadPrompt({
      surface: "session",
      root,
      repliesBeforeAsk: many,
      ask,
      work: [],
    });
    expect(prompt).toContain("(4 earlier replies not shown)");
    expect(prompt).not.toContain("note 4.");
    expect(prompt).toContain("note 5.");
    expect(prompt).toContain("Make the Send button blue.");
  });

  test("shows shipped work and the coordinator's revert path", () => {
    const prompt = threadPrompt({
      surface: "coordinator",
      root,
      repliesBeforeAsk: replies,
      ask: post("Ruth Lee", 900, "@Eva I missed this. I want blue back."),
      work: [
        {
          kind: "task",
          ref: "#12",
          title: "Green Send button",
          status: "done",
          summary: "Change the Send button colour to green.",
          pr: { url: "https://github.com/acme/web/pull/40", state: "merged" },
        },
      ],
    });
    expect(prompt).toContain(
      'Task #12 "Green Send button", shipped (task status done). PR: https://github.com/acme/web/pull/40 (merged).',
    );
    expect(prompt).toContain("message the task that made the change");
  });
});
