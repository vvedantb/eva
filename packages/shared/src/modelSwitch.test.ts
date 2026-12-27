import { describe, expect, test } from "bun:test";
import { findModelSwitchLabels } from "./modelSwitch";

type Sent = Parameters<typeof findModelSwitchLabels>[0][number];

const sent = (_id: string, model?: Sent["model"], reasoningLevel?: Sent["reasoningLevel"]): Sent => ({
  _id,
  role: "user",
  model,
  reasoningLevel,
});
const labelsOf = (messages: Sent[]) =>
  Object.fromEntries(findModelSwitchLabels(messages, (provider) => (provider === "claude" ? "Claude" : provider)));

describe("findModelSwitchLabels", () => {
  test("names only what changed", () => {
    expect(
      labelsOf([
        sent("first", "claude:opus", "medium"),
        { _id: "reply", role: "assistant" },
        sent("same", "claude:opus", "medium"),
        sent("level", "claude:opus", "high"),
        sent("model", "claude:sonnet", "high"),
        sent("both", "claude:opus", "low"),
      ]),
    ).toEqual({
      level: "Medium → High",
      model: "Opus → Sonnet",
      both: "Sonnet High → Opus Low",
    });
  });

  test("names the provider when it changes", () => {
    const { codex } = labelsOf([sent("claude", "claude:opus", "high"), sent("codex", "codex:gpt-5.6-sol", "high")]);
    expect(codex).toStartWith("Claude Opus → ");
  });

  test("messages with no recorded model mark nothing", () => {
    expect(labelsOf([sent("legacy"), sent("first-stamped", "claude:opus")])).toEqual({});
  });

  test("a message with no stored level is not a change", () => {
    expect(
      labelsOf([
        sent("before", "claude:opus", "medium"),
        sent("comment", "claude:opus"),
        sent("same", "claude:opus", "medium"),
        sent("comment-two", "claude:opus"),
        sent("raised", "claude:opus", "high"),
      ]),
    ).toEqual({ raised: "Medium → High" });
  });

  test("a switch on an automatic message shows on the next person's message", () => {
    expect(
      labelsOf([
        sent("before", "claude:opus", "high"),
        { ...sent("automatic", "claude:sonnet", "high"), sentViaOrchestrator: true },
        sent("after", "claude:sonnet", "high"),
      ]),
    ).toEqual({ after: "Opus → Sonnet" });
  });
});
