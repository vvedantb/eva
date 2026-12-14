import { expect, test } from "bun:test";
import fc from "fast-check";
import type { JSONContent } from "@tiptap/core";
import { markdownToDocJson } from "../../convex/_docEditor/markdown";

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bulletList"; items: string[] }
  | { kind: "codeBlock"; lines: string[] };

const textArb = fc
  .array(fc.stringMatching(/^[a-z][a-z0-9]{0,7}$/), { minLength: 1, maxLength: 6 })
  .map((words) => words.join(" "));

const blockArb: fc.Arbitrary<Block> = fc.oneof(
  fc
    .tuple(fc.integer({ min: 1, max: 6 }), textArb)
    .map(([level, text]): Block => ({ kind: "heading", level, text })),
  textArb.map((text): Block => ({ kind: "paragraph", text })),
  fc
    .array(textArb, { minLength: 1, maxLength: 4 })
    .map((items): Block => ({ kind: "bulletList", items })),
  fc
    .array(textArb, { minLength: 1, maxLength: 3 })
    .map((lines): Block => ({ kind: "codeBlock", lines })),
);

function toMarkdown(block: Block): string {
  switch (block.kind) {
    case "heading":
      return `${"#".repeat(block.level)} ${block.text}`;
    case "paragraph":
      return block.text;
    case "bulletList":
      return block.items.map((item) => `- ${item}`).join("\n");
    case "codeBlock":
      return ["```", ...block.lines, "```"].join("\n");
  }
}

function textOf(node: JSONContent): string {
  if (node.text !== undefined) return node.text;
  return (node.content ?? []).map(textOf).join("");
}

function noAdjacentLists(blocks: Block[]): boolean {
  return blocks.every((block, i) => i === 0 || block.kind !== "bulletList" || blocks[i - 1]?.kind !== "bulletList");
}

test("0143b3768: markdown seeding keeps one editor block per markdown block with the same text", () => {
  fc.assert(
    fc.property(fc.array(blockArb, { minLength: 1, maxLength: 6 }).filter(noAdjacentLists), (blocks) => {
      const doc = markdownToDocJson(blocks.map(toMarkdown).join("\n\n"));
      const nodes = doc.content ?? [];
      expect(nodes.map((node) => node.type)).toEqual(blocks.map((block) => block.kind));
      blocks.forEach((block, i) => {
        const node = nodes[i] ?? {};
        if (block.kind === "heading") {
          expect(node.attrs?.level).toBe(block.level);
          expect(textOf(node)).toBe(block.text);
        } else if (block.kind === "paragraph") {
          expect(textOf(node)).toBe(block.text);
        } else if (block.kind === "bulletList") {
          expect((node.content ?? []).map(textOf)).toEqual(block.items);
        } else {
          expect(textOf(node)).toBe(block.lines.join("\n"));
        }
      });
    }),
    { numRuns: 60 },
  );
});
