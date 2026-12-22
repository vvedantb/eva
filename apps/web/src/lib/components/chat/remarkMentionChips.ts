import { CONVEX_ID_PATTERN, chipKindOfToken, mentionChipHref } from "@eva/shared";

interface MdNode {
  type: string;
  url?: string;
  value?: string;
  children?: MdNode[];
}

function rewriteChildren(node: MdNode): void {
  const children = node.children;
  if (!children) return;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];

    if (
      child.type === "link" &&
      typeof child.url === "string" &&
      CONVEX_ID_PATTERN.test(child.url)
    ) {
      const prev = i > 0 ? children[i - 1] : undefined;
      const kind =
        prev && prev.type === "text" && typeof prev.value === "string"
          ? chipKindOfToken(prev.value.slice(-1))
          : null;
      if (kind && prev && typeof prev.value === "string") {
        prev.value = prev.value.slice(0, -1);
        child.url = mentionChipHref(kind, child.url);
      }
      continue;
    }

    rewriteChildren(child);
  }
}

export function remarkMentionChips() {
  return (tree: MdNode): void => rewriteChildren(tree);
}
