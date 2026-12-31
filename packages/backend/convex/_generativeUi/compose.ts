import type { Spec, UIElement } from "@json-render/core";
import type { ChatUiBlock, RenderUiInput } from "./schema";

function blockElement(block: ChatUiBlock): UIElement {
  switch (block.kind) {
    case "heading":
      return { type: "Heading", props: { text: block.text, level: "h3" } };
    case "text":
      return { type: "Text", props: { text: block.text, variant: block.emphasis } };
    case "metric":
      return {
        type: "Metric",
        props: {
          label: block.label,
          value: block.value,
          delta: block.delta ?? null,
          tone: block.tone,
        },
      };
    case "badge":
      return { type: "Badge", props: { text: block.text, tone: block.tone } };
    case "callout":
      return {
        type: "Callout",
        props: { title: block.title ?? null, text: block.text, tone: block.tone },
      };
    case "progress":
      return {
        type: "Progress",
        props: { label: block.label ?? null, value: block.value },
      };
    case "checklist":
      return { type: "Checklist", props: { items: block.items } };
    case "table":
      return {
        type: "Table",
        props: { columns: block.columns, rows: block.rows },
      };
    case "keyValue":
      return { type: "KeyValue", props: { items: block.items } };
    case "code":
      return {
        type: "Code",
        props: { code: block.code, language: block.language ?? null },
      };
    case "image":
      return {
        type: "Image",
        props: { url: block.url, alt: block.alt ?? null },
      };
    case "button":
      return {
        type: "Button",
        props: { label: block.label, variant: block.variant },
        on: block.reply
          ? { press: { action: "reply", params: { message: block.reply } } }
          : block.url
            ? { press: { action: "open_url", params: { url: block.url } } }
            : {},
      };
  }
}

function rowElement(
  kind: ChatUiBlock["kind"],
  children: string[],
): UIElement | null {
  if (kind === "metric" && children.length > 1) {
    const columns = children.length === 2 || children.length === 4 ? 2 : 3;
    return { type: "Grid", props: { columns, gap: "md" }, children };
  }
  if (kind === "button" || kind === "badge") {
    return {
      type: "Stack",
      props: { direction: "horizontal", gap: "sm", align: "center" },
      children,
    };
  }
  return null;
}

export function composeChatUiPanel({
  title,
  blocks,
}: Pick<RenderUiInput, "title" | "blocks">): Spec {
  const elements: Record<string, UIElement> = {};
  const rootChildren: string[] = [];

  let start = 0;
  while (start < blocks.length) {
    const { kind } = blocks[start];
    let end = start;
    const ids: string[] = [];
    while (end < blocks.length && blocks[end].kind === kind) {
      const id = `block_${end}`;
      elements[id] = blockElement(blocks[end]);
      ids.push(id);
      end += 1;
    }
    const row = rowElement(kind, ids);
    if (row) {
      elements[`row_${start}`] = row;
      rootChildren.push(`row_${start}`);
    } else {
      rootChildren.push(...ids);
    }
    start = end;
  }

  elements.root = title
    ? {
        type: "Panel",
        props: { title, description: null },
        children: rootChildren,
      }
    : {
        type: "Stack",
        props: { direction: "vertical", gap: "md", align: "stretch" },
        children: rootChildren,
      };
  return { root: "root", elements };
}
