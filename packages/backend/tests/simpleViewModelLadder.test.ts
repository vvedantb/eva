import { describe, expect, it } from "bun:test";
import {
  snapToSimpleViewLadder,
} from "../convex/_validators/aiModels";

describe("snapToSimpleViewLadder", () => {
  it("keeps an exact ladder model", () => {
    expect(snapToSimpleViewLadder("cursor:grok-4.7")).toBe("cursor:grok-4.7");
    expect(snapToSimpleViewLadder("claude:opus")).toBe("claude:opus");
  });

  it("snaps Claude family onto opus, fable onto fable", () => {
    expect(snapToSimpleViewLadder("claude:sonnet")).toBe("claude:opus");
    expect(snapToSimpleViewLadder("claude:claude-opus-4-6")).toBe("claude:opus");
    expect(snapToSimpleViewLadder("claude:claude-fable-5")).toBe(
      "claude:claude-fable-5-2",
    );
    expect(snapToSimpleViewLadder("claude:claude-fable-5-2")).toBe(
      "claude:claude-fable-5-2",
    );
  });

  it("snaps Cursor composer and grok 4.5 variants onto their ticks", () => {
    expect(snapToSimpleViewLadder("cursor:composer-2")).toBe(
      "cursor:composer-2.5",
    );
    expect(snapToSimpleViewLadder("cursor:grok-4.5-high")).toBe(
      "cursor:grok-4.5",
    );
    expect(snapToSimpleViewLadder("cursor:gpt-6-astra")).toBe(
      "cursor:grok-4.7",
    );
  });
});
