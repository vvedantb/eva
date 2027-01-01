import { describe, expect, test, vi } from "bun:test";
import {
  MAX_CHAT_ATTACHMENTS,
  PASTE_ATTACHMENT_THRESHOLD_CHARS,
  attachPastedTextIfLarge,
  buildPastedTextFile,
} from "./attachmentMeta";
import { messageAttachments, splitAgentMedia } from "@eva/shared";

describe("attachPastedTextIfLarge", () => {
  test("pastes shorter than the threshold stay inline", () => {
    const add = vi.fn();
    const text = "a".repeat(PASTE_ATTACHMENT_THRESHOLD_CHARS - 1);
    expect(attachPastedTextIfLarge(text, 0, add)).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });

  test("a paste exactly at the threshold attaches", () => {
    const add = vi.fn();
    const text = "a".repeat(PASTE_ATTACHMENT_THRESHOLD_CHARS);
    expect(attachPastedTextIfLarge(text, 0, add)).toBe(true);
    expect(add).toHaveBeenCalledTimes(1);
  });

  test("a large paste under the cap attaches one file", () => {
    const add = vi.fn<(files: File[]) => void>();
    const text = "a".repeat(PASTE_ATTACHMENT_THRESHOLD_CHARS + 5000);
    expect(attachPastedTextIfLarge(text, MAX_CHAT_ATTACHMENTS - 1, add)).toBe(
      true,
    );
    expect(add).toHaveBeenCalledTimes(1);
    const [files] = add.mock.calls[0] ?? [[]];
    expect(files).toHaveLength(1);
  });

  test("a large paste at the cap falls back to inline", () => {
    const add = vi.fn();
    const text = "a".repeat(PASTE_ATTACHMENT_THRESHOLD_CHARS + 5000);
    expect(attachPastedTextIfLarge(text, MAX_CHAT_ATTACHMENTS, add)).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });
});

describe("buildPastedTextFile", () => {
  test("names the file and marks it plain text", async () => {
    const file = buildPastedTextFile("hello world");
    expect(file.name).toBe("pasted-text.txt");
    expect(file.type).toStartWith("text/plain");
    expect(await file.text()).toBe("hello world");
  });
});

describe("message attachments and agent media", () => {
  test("falls back to the legacy URL list as images, and drops gone blobs", () => {
    expect(
      messageAttachments({ attachmentUrls: ["https://a.test/1.png", null] }),
    ).toEqual([{ url: "https://a.test/1.png", contentType: "image/*" }]);
    expect(
      messageAttachments({
        attachments: [{ url: "https://a.test/n.md", contentType: "text/markdown" }],
        attachmentUrls: ["https://a.test/ignored.png"],
      }),
    ).toEqual([{ url: "https://a.test/n.md", contentType: "text/markdown" }]);
  });

  test("splits captures into videos and images, skipping gone blobs", () => {
    expect(
      splitAgentMedia([
        { url: "https://a.test/r.mp4", contentType: "video/mp4" },
        {
          url: "https://a.test/c.webm",
          contentType: "video/webm",
          chapters: [{ at: 1.5, title: "Warning shows", result: "passed" }],
        },
        {
          url: "https://a.test/s.png",
          contentType: "image/png",
          name: "empty-box_page.png",
        },
        { url: null, contentType: "image/png" },
        { url: "https://a.test/u", contentType: null, name: ".png" },
      ]),
    ).toEqual({
      videos: [
        { url: "https://a.test/r.mp4", caption: null, chapters: [] },
        {
          url: "https://a.test/c.webm",
          caption: null,
          chapters: [{ at: 1.5, title: "Warning shows", result: "passed" }],
        },
      ],
      images: [
        { url: "https://a.test/s.png", caption: "Empty box page" },
        { url: "https://a.test/u", caption: null },
      ],
    });
  });
});
