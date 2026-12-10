import { describe, expect, test } from "bun:test";
import { agentTranscriptTail } from "./chatRows";

describe("agentTranscriptTail", () => {
  test("skips system alerts so the tail holds real messages", () => {
    const messages = [
      { content: "Evaluate screen-relay" },
      { content: "Findings: benchmarks attached" },
      { content: "Sandbox paused after 8 min idle", isSystemAlert: true },
      { content: "Sandbox reconnected", isSystemAlert: true },
      { content: "Sandbox startup unfinished", isSystemAlert: true },
    ];
    expect(agentTranscriptTail(messages, 2).map((row) => row.content)).toEqual([
      "Evaluate screen-relay",
      "Findings: benchmarks attached",
    ]);
    expect(agentTranscriptTail(messages, 0)).toEqual([]);
  });
});
