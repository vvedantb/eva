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
      comment: "Use the invoices list",
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    expect(formatCitationBlock(citation)).toContain(
      '<cited_assistant messageId="msg_1">',
    );
    expect(formatCitationBlock(citation)).toContain("Fix the empty state");
    expect(formatCitationBlock(citation)).toContain(
      "Comment: Use the invoices list",
    );
    expect(appendCitationsToPrompt("Please revisit", [citation])).toBe(
      `Please revisit\n\n${formatCitationBlock(citation)}`,
    );
  });

  test("chip preview prefers the comment, then truncates", () => {
    const citation = createCitation({
      messageId: "m",
      text: "short quote",
      comment: "a".repeat(80),
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    expect(citationPreview(citation).endsWith("…")).toBe(true);
    expect(citationPreview({ ...citation, comment: "" })).toBe("short quote");
  });

  test("parses sent blocks back into quote segments", () => {
    const citation = createCitation({
      messageId: "msg_1",
      text: "see </cited_assistant> here",
      comment: "Do this\nnow",
    });
    expect(citation).not.toBeNull();
    if (!citation) return;
    const segments = parseCitationSegments(
      appendCitationsToPrompt("ok", [citation, { ...citation, comment: "" }]),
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
      comment: "Do this\nnow",
    });
    expect(segments[3]).toMatchObject({ comment: "" });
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
    expect(addCitation([reply], { ...reply, id: "again" })).toEqual([reply]);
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
