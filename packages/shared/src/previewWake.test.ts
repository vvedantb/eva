import { describe, expect, it } from "bun:test";
import { chatPreviewWakeKind, previewWakePath } from "./previewWake";

describe("chat preview link", () => {
  it("opens the project preview from a project chat, not the coordinator's sandbox", () => {
    expect(
      previewWakePath({ kind: chatPreviewWakeKind("project"), id: "p1", port: 3000 }),
    ).toBe("/p/project-preview/p1?port=3000");
  });

  it("opens the session's own sandbox from a session chat", () => {
    expect(previewWakePath({ kind: chatPreviewWakeKind("session"), id: "s1" })).toBe(
      "/p/session/s1",
    );
  });
});
