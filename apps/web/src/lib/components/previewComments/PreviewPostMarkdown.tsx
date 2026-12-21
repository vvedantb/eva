import type { ReactNode } from "react";
import {
  parseThreadMarkdown,
  type MarkdownBlock,
  type MarkdownInline,
} from "@eva/shared/threadMarkdown";
import { MarkdownLink, cn } from "@vvedantb/ui";

function Inline({ nodes }: { nodes: readonly MarkdownInline[] }): ReactNode {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case "text":
        return node.text;
      case "code":
        return (
          <code key={index} className="rounded bg-muted px-1 font-mono text-[0.85em]">
            {node.text}
          </code>
        );
      case "strong":
        return (
          <strong key={index} className="font-semibold">
            <Inline nodes={node.children} />
          </strong>
        );
      case "em":
        return (
          <em key={index}>
            <Inline nodes={node.children} />
          </em>
        );
      case "link":
        return (
          <MarkdownLink key={index} href={node.href}>
            <Inline nodes={node.children} />
          </MarkdownLink>
        );
    }
  });
}

function Block({ block }: { block: MarkdownBlock }) {
  switch (block.kind) {
    case "paragraph":
      return (
        <p className="whitespace-pre-line">
          <Inline nodes={block.inline} />
        </p>
      );
    case "heading":
      return (
        <p className="font-semibold">
          <Inline nodes={block.inline} />
        </p>
      );
    case "quote":
      return (
        <p className="pl-3 text-muted-foreground">
          <Inline nodes={block.inline} />
        </p>
      );
    case "code":
      return (
        <pre className="overflow-x-auto rounded bg-muted p-2 font-mono text-xs">
          <code>{block.text}</code>
        </pre>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className={cn("space-y-1 pl-5", block.ordered ? "list-decimal" : "list-disc")}>
          {block.items.map((item, index) => (
            <li key={index}>
              <Inline nodes={item} />
            </li>
          ))}
        </Tag>
      );
    }
  }
}

/** Eva's markdown in a comment thread, light enough for the comments drawer inside a previewed app. */
export function PreviewPostMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("space-y-2 break-words", className)}>
      {parseThreadMarkdown(text).map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}
