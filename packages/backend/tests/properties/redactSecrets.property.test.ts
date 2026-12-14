import { expect, test } from "bun:test";
import fc from "fast-check";
import { redactSecrets } from "@eva/shared/redactSecrets";

const ALNUM = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const UPPER_DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function charsFrom(alphabet: string, minLength: number, maxLength: number): fc.Arbitrary<string> {
  return fc
    .array(fc.constantFrom(...alphabet.split("")), { minLength, maxLength })
    .map((chars) => chars.join(""));
}

const githubAppTokenArb = fc
  .tuple(fc.constantFrom("ghs_", "ghp_", "gho_", "ghu_", "ghr_"), charsFrom(ALNUM, 20, 40))
  .map(([prefix, body]) => `${prefix}${body}`);

const secretArb = fc.oneof(
  githubAppTokenArb,
  charsFrom(ALNUM, 20, 40).map((body) => `github_pat_${body}`),
  charsFrom(ALNUM, 20, 48).map((body) => `sk-${body}`),
  charsFrom(UPPER_DIGITS, 16, 16).map((body) => `AKIA${body}`),
  fc.tuple(charsFrom(ALNUM, 10, 30), charsFrom(ALNUM, 4, 30)).map(([head, tail]) => `eyJ${head}.${tail}`),
);

const separatorArb = fc.constantFrom(" ", "\n", "\t", "=", ": ", "\"", "'", ",", "(", ")");

const prose = fc.string({ maxLength: 30 });

function embedded(secret: fc.Arbitrary<string>, wrap: (secret: string) => string): fc.Arbitrary<{ text: string; secret: string }> {
  return fc
    .tuple(prose, separatorArb, secret, separatorArb, prose)
    .map(([before, open, value, close, after]) => ({
      text: `${before}${open}${wrap(value)}${close}${after}`,
      secret: value,
    }));
}

const leakCaseArb = fc.oneof(
  embedded(secretArb, (value) => value),
  embedded(charsFrom(ALNUM, 20, 60), (value) => `Authorization: Bearer ${value}`),
  fc
    .tuple(prose, fc.constantFrom("https", "http", "git+https"), charsFrom(ALNUM, 1, 15), charsFrom(ALNUM, 8, 40), charsFrom(ALNUM, 1, 15), prose)
    .map(([before, scheme, user, value, host, after]) => ({
      text: `${before} ${scheme}://${user}:${value}@${host}.example/org/repo ${after}`,
      secret: value,
    })),
);

test("dcd8aa3a3: a token embedded anywhere in log text never survives redaction", () => {
  fc.assert(
    fc.property(leakCaseArb, ({ text, secret }) => {
      expect(redactSecrets(text).includes(secret)).toBe(false);
    }),
    { numRuns: 500 },
  );
});

test("dcd8aa3a3: a GitHub app token is caught even inside URL-escaped text", () => {
  fc.assert(
    fc.property(prose, fc.constantFrom("%3A", "%40", "%2F", "x"), githubAppTokenArb, prose, (before, glue, secret, after) => {
      expect(redactSecrets(`${before}${glue}${secret}%40${after}`).includes(secret)).toBe(false);
    }),
  );
});

test("dcd8aa3a3: redaction is idempotent", () => {
  fc.assert(
    fc.property(fc.oneof(leakCaseArb.map(({ text }) => text), fc.string()), (text) => {
      const once = redactSecrets(text);
      expect(redactSecrets(once)).toBe(once);
    }),
    { numRuns: 500 },
  );
});

test("dcd8aa3a3: a URL with no userinfo is left alone even when its path holds ':' and '@'", () => {
  const segment = charsFrom("abcdefghijklmnopqrstuvwxyz0123456789.-", 1, 12);
  fc.assert(
    fc.property(
      fc.constantFrom("http", "https"),
      charsFrom("abcdefghijklmnopqrstuvwxyz", 1, 12),
      fc.integer({ min: 1, max: 65535 }),
      fc.array(fc.tuple(segment, fc.constantFrom("", "@", ":", "@fs", ":x@")), { minLength: 1, maxLength: 4 }),
      (scheme, host, port, parts) => {
        const path = parts.map(([part, mark]) => `${mark}${part}`).join("/");
        const line = `GET ${scheme}://${host}:${port}/${path} 200`;
        expect(redactSecrets(line)).toBe(line);
      },
    ),
  );
});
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
