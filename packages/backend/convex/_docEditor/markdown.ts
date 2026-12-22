import StarterKit from "@tiptap/starter-kit";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import type { JSONContent } from "@tiptap/core";

const EMPTY_DOC: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

export function markdownToDocJson(markdown: string): JSONContent {
  if (!markdown.trim()) return EMPTY_DOC;
  const manager = new MarkdownManager({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] } }),
      Markdown.configure({ markedOptions: { gfm: true } }),
    ],
    markedOptions: { gfm: true },
  });
  const json = manager.parse(markdown);
  if (!json.content || json.content.length === 0) return EMPTY_DOC;
  return json;
}
