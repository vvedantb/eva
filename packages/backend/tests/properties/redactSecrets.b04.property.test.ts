import { expect, test } from "bun:test";
import fc from "fast-check";
import { redactSecrets } from "@eva/shared/redactSecrets";

const tokenArb = fc
  .tuple(
    fc.constantFrom("ghs_", "ghp_", "gho_", "ghu_"),
    fc.stringMatching(/^[A-Za-z0-9]{20,40}$/),
  )
  .map(([prefix, body]) => `${prefix}${body}`);

const nameArb = fc.stringMatching(/^[a-z][a-z0-9-]{0,15}$/);

function shellEscape(text: string, escaped: boolean[]): string {
  return Array.from(text, (char, index) =>
    escaped[index % escaped.length] && !/[A-Za-z0-9_]/.test(char)
      ? `\\${char}`
      : char,
  ).join("");
}

test("2b8e945f5: a GitHub token in a git command never survives redaction, even when the URL is shell-escaped", () => {
  fc.assert(
    fc.property(
      tokenArb,
      nameArb,
      nameArb,
      fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }),
      fc.string({ maxLength: 30 }),
      fc.string({ maxLength: 30 }),
      (token, owner, repo, escaped, before, after) => {
        const url = `https://x-access-token:${token}@github.com/${owner}/${repo}.git`;
        const command = `${before} git clone ${shellEscape(url, escaped)} /tmp/repo ${after}`;
        expect(redactSecrets(command).includes(token)).toBe(false);
      },
    ),
  );
});
