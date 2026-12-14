import { expect, test } from "bun:test";
import fc from "fast-check";
import { parseSkillMarkdown } from "../../convex/_repoSkills/skillMarkdown";

const wordArb = fc.stringMatching(/^[a-z0-9]{1,8}$/);
const wordsArb = fc.array(wordArb, { minLength: 1, maxLength: 8 });
const styleArb = fc.constantFrom("inline", "quoted", "folded", "literal", "bare");

function chunk(words: string[], size: number): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < words.length; i += size) {
    out.push(words.slice(i, i + size));
  }
  return out;
}

function descriptionLines(style: string, words: string[], perLine: number, indent: string): string[] {
  const text = words.join(" ");
  if (style === "inline") return [`description: ${text}`];
  if (style === "quoted") return [`description: "${text}"`];
  const head = style === "folded" ? "description: >" : style === "literal" ? "description: |" : "description:";
  return [head, ...chunk(words, perLine).map((line) => `${indent}${line.join(" ")}`)];
}

test("e039c51a1: SKILL.md description parses to the same words in every YAML style", () => {
  fc.assert(
    fc.property(
      wordArb,
      wordsArb,
      styleArb,
      fc.integer({ min: 1, max: 3 }),
      fc.constantFrom("  ", "    ", "\t"),
      fc.boolean(),
      (name, words, style, perLine, indent, trailingKey) => {
        const lines = [
          "---",
          `name: ${name}`,
          ...descriptionLines(style, words, perLine, indent),
          ...(trailingKey ? ["license: mit"] : []),
          "---",
          "",
          "# Body",
        ];
        const result = parseSkillMarkdown(lines.join("\n"), "fallback");
        expect(result).toEqual({
          ok: true,
          skill: { title: name, description: words.join(" ") },
        });
      },
    ),
  );
});
