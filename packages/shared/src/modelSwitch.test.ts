import { describe, expect, test } from "bun:test";
import { findChatSwitchLines } from "./modelSwitch";

type Sent = Parameters<typeof findChatSwitchLines>[0][number];

const sent = (_id: string, model?: Sent["model"], reasoningLevel?: Sent["reasoningLevel"]): Sent => ({
  _id,
  role: "user",
  model,
  reasoningLevel,
});
const linesOf = (messages: Sent[]) =>
  Object.fromEntries(
    [...findChatSwitchLines(messages)].map(([id, lines]) => [id, lines.map((line) => line.text).join("; ")]),
  );

describe("findChatSwitchLines", () => {
  test("names only what changed", () => {
    expect(
      linesOf([
        sent("first", "claude:opus", "medium"),
        { _id: "reply", role: "assistant" },
        sent("same", "claude:opus", "medium"),
        sent("level", "claude:opus", "high"),
        sent("model", "claude:sonnet", "high"),
        sent("both", "claude:opus", "low"),
      ]),
    ).toEqual({
      level: "Reasoning changed from Medium to High",
      model: "Model changed from Opus to Sonnet",
      both: "Model changed from Sonnet High to Opus Low",
    });
  });

  test("a provider switch has no line: the handoff alert is its status", () => {
    expect(linesOf([sent("claude", "claude:opus", "high"), sent("codex", "codex:gpt-5.6-sol", "low")])).toEqual({});
  });

  test("messages with no recorded model mark nothing", () => {
    expect(linesOf([sent("legacy"), sent("first-stamped", "claude:opus")])).toEqual({});
  });

  test("a message with no stored level ran at the model's default", () => {
    expect(
      linesOf([
        sent("opus-medium", "claude:opus", "medium"),
        sent("opus-default", "claude:opus"),
        sent("sonnet-medium", "claude:sonnet", "medium"),
        sent("sonnet-default", "claude:sonnet"),
        sent("sonnet-low", "claude:sonnet", "low"),
      ]),
    ).toEqual({
      "sonnet-medium": "Model changed from Opus to Sonnet",
      "sonnet-default": "Reasoning changed from Medium to High",
      "sonnet-low": "Reasoning changed from High to Low",
    });
  });

  test("a model without reasoning levels never shows one", () => {
    expect(
      linesOf([
        sent("sonnet", "claude:sonnet", "high"),
        sent("haiku", "claude:haiku"),
        sent("back", "claude:sonnet", "medium"),
      ]),
    ).toEqual({ haiku: "Model changed from Sonnet to Haiku", back: "Model changed from Haiku to Sonnet" });
  });

  test("a switch on an automatic message shows on the next person's message", () => {
    expect(
      linesOf([
        sent("before", "claude:opus", "high"),
        { ...sent("automatic", "claude:sonnet", "high"), sentViaOrchestrator: true },
        sent("after", "claude:sonnet", "high"),
      ]),
    ).toEqual({ after: "Model changed from Opus to Sonnet" });
  });

  test("names a toggle only when both models offer it and both rows recorded it", () => {
    const off = { thinkingEnabled: true, use1mContext: false, fastMode: false };
    const run = (id: string, model: Sent["model"], runTraits?: Sent["runTraits"]) => ({
      ...sent(id, model, "high"),
      runTraits,
    });
    expect(
      linesOf([
        run("legacy", "claude:sonnet"),
        run("first", "claude:sonnet", off),
        run("big", "claude:sonnet", { ...off, use1mContext: true }),
        run("haiku", "claude:haiku", off),
        run("quiet", "claude:haiku", { ...off, thinkingEnabled: false }),
      ]),
    ).toEqual({
      big: "1M context turned on",
      haiku: "Model changed from Sonnet to Haiku",
      quiet: "Thinking turned off",
    });
  });

  test("names an AI account switch", () => {
    const run = (id: string, credentialAccountId: string | undefined, credentialSourceLabel: string) => ({
      ...sent(id, "claude:opus"),
      credentialAccountId,
      credentialSourceLabel,
    });
    expect(
      linesOf([
        run("team", undefined, "Team"),
        run("own", "a1", "Priya"),
        run("same", "a1", "Priya"),
        run("older-row", undefined, "Priya"),
        run("second", "a2", "Priya"),
      ]),
    ).toEqual({
      own: "AI account changed from Team to Priya",
      second: "Switched to another of Priya's AI accounts",
    });
  });
});
