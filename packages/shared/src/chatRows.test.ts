import { describe, expect, test } from "bun:test";
import { agentTranscriptTail, orderChatRows } from "./chatRows";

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

describe("orderChatRows", () => {
  const at = (clock: string) => Date.parse(`2026-12-18T${clock}Z`);
  const user = (id: string, clock: string) => ({ _id: id, _creationTime: at(clock), role: "user", content: id });
  const reply = (id: string, clock: string, finished?: string, content = id) => ({
    _id: id,
    _creationTime: at(clock),
    role: "assistant",
    content,
    ...(finished === undefined ? {} : { finishedAt: at(finished) }),
  });
  const ids = (rows: { _id: string; _creationTime: number }[]) => orderChatRows([...rows]).map((row) => row._id);

  test("a message sent during Eva's turn shows above her reply", () => {
    const rows = [
      user("so is everything done?", "14:26:20"),
      reply("reply", "14:26:20.001", "14:26:42"),
      user("mid-turn", "14:26:26"),
    ];
    expect(ids(rows)).toEqual(["so is everything done?", "mid-turn", "reply"]);
  });

  test("the open reply stays last while Eva works, and stays there when it finishes", () => {
    const sent = user("so is everything done?", "14:26:20");
    const midTurn = user("mid-turn", "14:26:26");
    expect(ids([sent, reply("reply", "14:26:20.001", undefined, ""), midTurn])).toEqual([
      "so is everything done?",
      "mid-turn",
      "reply",
    ]);
    expect(ids([sent, reply("reply", "14:26:20.001", "14:26:42"), midTurn])).toEqual([
      "so is everything done?",
      "mid-turn",
      "reply",
    ]);
  });

  test("reply parts stay under the reply they split from; later messages follow", () => {
    const rows = [
      user("a", "15:05:12"),
      reply("reply", "15:05:12.001", "15:05:30"),
      user("b", "15:05:26"),
      reply("part", "15:05:30.002", "15:05:30"),
      user("c", "15:05:51"),
    ];
    expect(ids(rows)).toEqual(["a", "b", "reply", "part", "c"]);
  });

  test("rows already in order come back as the same array", () => {
    const rows = [user("a", "10:00:00"), reply("r", "10:00:00.001", "10:00:05"), user("b", "10:00:06")];
    expect(orderChatRows(rows)).toBe(rows);
  });
});
