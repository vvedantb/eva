export type MarkdownInline =
  | { kind: "text"; text: string }
  | { kind: "strong"; children: MarkdownInline[] }
  | { kind: "em"; children: MarkdownInline[] }
  | { kind: "code"; text: string }
  | { kind: "link"; href: string; children: MarkdownInline[] };

export type MarkdownBlock =
  | { kind: "paragraph"; inline: MarkdownInline[] }
  | { kind: "heading"; inline: MarkdownInline[] }
  | { kind: "quote"; inline: MarkdownInline[] }
  | { kind: "list"; ordered: boolean; items: MarkdownInline[][] }
  | { kind: "code"; text: string };

const INLINE_PATTERN =
  /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|\*([^*\s][^*]*?)\*|(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;
const LIST_ITEM = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/;
const HEADING = /^#{1,6}\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;
const FENCE = /^\s*```/;

function safeHref(href: string): string | null {
  return /^(https?:\/\/|\/(?!\/))/.test(href) ? href : null;
}

export function parseInlineMarkdown(text: string): MarkdownInline[] {
  const nodes: MarkdownInline[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    if (match.index > cursor) nodes.push({ kind: "text", text: text.slice(cursor, match.index) });
    const [whole, code, label, href, strong, em, url] = match;
    if (code !== undefined) {
      nodes.push({ kind: "code", text: code });
    } else if (label !== undefined && href !== undefined) {
      const safe = safeHref(href);
      nodes.push(
        safe
          ? { kind: "link", href: safe, children: parseInlineMarkdown(label) }
          : { kind: "text", text: label },
      );
    } else if (strong !== undefined) {
      nodes.push({ kind: "strong", children: parseInlineMarkdown(strong) });
    } else if (em !== undefined) {
      nodes.push({ kind: "em", children: parseInlineMarkdown(em) });
    } else if (url !== undefined) {
      nodes.push({ kind: "link", href: url, children: [{ kind: "text", text: url }] });
    } else {
      nodes.push({ kind: "text", text: whole });
    }
    cursor = match.index + whole.length;
  }
  if (cursor < text.length) nodes.push({ kind: "text", text: text.slice(cursor) });
  return nodes;
}

/**
 * The markdown Eva writes in short replies (paragraphs, lists, headings,
 * quotes, code, bold, italics, links) as a tree a client renders without
 * injecting HTML. Links keep only http(s) and absolute paths. For surfaces
 * that cannot load the chat's full renderer, such as the comments drawer
 * inside a previewed app.
 */
export function parseThreadMarkdown(markdown: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let code: string[] | null = null;
  const flush = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: "paragraph", inline: parseInlineMarkdown(paragraph.join("\n")) });
      paragraph = [];
    }
  };
  for (const line of markdown.split("\n")) {
    if (code !== null) {
      if (FENCE.test(line)) {
        blocks.push({ kind: "code", text: code.join("\n") });
        code = null;
      } else {
        code.push(line);
      }
      continue;
    }
    if (FENCE.test(line)) {
      flush();
      code = [];
      continue;
    }
    const item = LIST_ITEM.exec(line);
    const heading = HEADING.exec(line);
    const quote = QUOTE.exec(line);
    const last = blocks.at(-1);
    if (item) {
      flush();
      const ordered = item[2] !== undefined;
      const inline = parseInlineMarkdown(item[3] ?? "");
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(inline);
      else blocks.push({ kind: "list", ordered, items: [inline] });
    } else if (heading) {
      flush();
      blocks.push({ kind: "heading", inline: parseInlineMarkdown(heading[1] ?? "") });
    } else if (quote) {
      flush();
      blocks.push({ kind: "quote", inline: parseInlineMarkdown(quote[1] ?? "") });
    } else if (line.trim() === "") {
      flush();
    } else if (paragraph.length === 0 && last?.kind === "list" && /^\s+\S/.test(line)) {
      const items = last.items;
      items[items.length - 1] = [
        ...(items.at(-1) ?? []),
        { kind: "text", text: " " },
        ...parseInlineMarkdown(line.trim()),
      ];
    } else {
      paragraph.push(line);
    }
  }
  if (code !== null) blocks.push({ kind: "code", text: code.join("\n") });
  flush();
  return blocks;
}
