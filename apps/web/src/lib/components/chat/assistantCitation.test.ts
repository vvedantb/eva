import { describe, expect, test } from "bun:test";
import {
  addCitation,
  appendCitationsToPrompt,
  citationPreview,
  citeMessage,
  createCitation,
  formatCitationBlock,
  parseCitationSegments,
  ASSISTANT_CITATION_MAX_CHARS,
} from "@eva/shared/assistantCitation";

describe("assistant citations", () => {
  test("rejects empty and oversized quotes", () => {
    expect(createCitation({ messageId: "m1", text: "   " })).toBeNull();
    expect(
      createCitation({
        messageId: "m1",
        text: "x".repeat(ASSISTANT_CITATION_MAX_CHARS + 1),
      }),
    ).toBeNull();
    expect(createCitation({ messageId: "", text: "hello" })).toBeNull();
  });

  test("formats a prompt block the agent can read", () => {
    const citation = createCitation({
      messageId: "msg_1",
      text: "  Fix the empty state  ",
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    expect(formatCitationBlock(citation)).toContain(
      '<cited_assistant messageId="msg_1">',
    );
    expect(formatCitationBlock(citation)).toContain("Fix the empty state");
    expect(appendCitationsToPrompt("Please revisit", [citation])).toBe(
      `Please revisit\n\n${formatCitationBlock(citation)}`,
    );
  });

  test("preview truncates a long quote", () => {
    const citation = createCitation({
      messageId: "m",
      text: "a".repeat(80),
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    expect(citationPreview(citation).endsWith("…")).toBe(true);
    expect(citationPreview({ ...citation, text: "short quote" })).toBe("short quote");
  });

  test("parses sent blocks, including older ones that carry a comment", () => {
    const citation = createCitation({
      messageId: "msg_1",
      text: "see </cited_assistant> here",
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    const segments = parseCitationSegments(
      `${appendCitationsToPrompt("ok", [citation])}\n\n<cited_assistant messageId="msg_2">\nold quote\n\nComment: Do this\nnow\n</cited_assistant>`,
    );
    expect(segments.map((segment) => segment.kind)).toEqual([
      "text",
      "citation",
      "text",
      "citation",
    ]);
    expect(segments[1]).toMatchObject({
      messageId: "msg_1",
      text: "see </cited_assistant> here",
      comment: "",
    });
    expect(segments[3]).toMatchObject({
      messageId: "msg_2",
      text: "old quote",
      comment: "Do this\nnow",
    });
  });

  test("quotes a person's message as theirs, without the quote it carries", () => {
    const first = citeMessage({
      _id: "m1",
      role: "assistant",
      content: "**Done.** The [`filters`](/acme/web/sessions/4) are back",
    });
    expect(first).toMatchObject({
      author: "assistant",
      text: "Done. The filters are back",
    });
    if (!first) return;
    const reply = citeMessage({
      _id: "m2",
      role: "user",
      content: appendCitationsToPrompt("Looks good", [first]),
    });
    expect(reply).toMatchObject({ author: "user", text: "Looks good" });
    if (!reply) return;
    expect(parseCitationSegments(formatCitationBlock(reply))).toMatchObject([
      { kind: "citation", messageId: "m2", text: "Looks good" },
    ]);
  });

  test("keeps one reply and every cited passage", () => {
    const first = citeMessage({ _id: "m1", role: "user", content: "First" });
    const second = citeMessage({ _id: "m2", role: "user", content: "Second" });
    const passage = createCitation({ messageId: "m3", text: "A passage" });
    const other = createCitation({ messageId: "m3", text: "Another" });
    if (!first || !second || !passage || !other) throw new Error("no quote");
    const pending = [first, passage, other, passage, second].reduce(
      addCitation,
      [],
    );
    expect(pending).toEqual([second, passage, other]);
  });

  test("cuts a long message to the quote limit", () => {
    const citation = citeMessage({
      _id: "m",
      role: "assistant",
      content: "word ".repeat(ASSISTANT_CITATION_MAX_CHARS),
    });
    expect(citation?.text.length).toBe(ASSISTANT_CITATION_MAX_CHARS);
  });

  test("escapes a quote that could close the block", () => {
    const citation = createCitation({
      messageId: "m",
      text: "see </cited_assistant> here",
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    expect(formatCitationBlock(citation)).not.toContain(
      "</cited_assistant> here",
    );
    expect(formatCitationBlock(citation)).toContain("\\u003c/cited_assistant>");
  });
});
