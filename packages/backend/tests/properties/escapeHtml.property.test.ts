import { expect, test } from "bun:test";
import fc from "fast-check";
import { escapeHtml } from "@eva/shared/escapeHtml";

const ENTITIES: ReadonlyArray<readonly [string, string]> = [
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&#39;", "'"],
  ["&amp;", "&"],
];

function unescapeHtml(value: string): string {
  return value.replace(/&(?:lt|gt|quot|#39|amp);/g, (entity) => ENTITIES.find(([name]) => name === entity)?.[1] ?? entity);
}

const textArb = fc.oneof(
  fc.string(),
  fc.array(fc.constantFrom("<", ">", '"', "'", "&", "&amp;", "&#39;", "a", " ", "on", "="), { maxLength: 12 }).map((parts) => parts.join("")),
);

test("df9c05671: escaped text holds no character that can leave a quoted attribute or open a tag", () => {
  fc.assert(
    fc.property(textArb, (text) => {
      const escaped = escapeHtml(text);
      for (const raw of ["<", ">", '"', "'"]) {
        expect(escaped.includes(raw)).toBe(false);
      }
    }),
  );
});

test("df9c05671: escaping is lossless, so decoding gives back the original text", () => {
  fc.assert(
    fc.property(textArb, (text) => {
      expect(unescapeHtml(escapeHtml(text))).toBe(text);
    }),
  );
});
