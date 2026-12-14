import { expect, test } from "bun:test";
import { createPrivateKey, generateKeyPairSync } from "node:crypto";
import fc from "fast-check";
import {
  ensurePkcs8PrivateKey,
  normalizePemKey,
} from "../../convex/githubPrivateKeyFormat";

const pkcs1Keys = [1024, 1024, 2048].map((modulusLength) =>
  generateKeyPairSync("rsa", { modulusLength })
    .privateKey.export({ format: "pem", type: "pkcs1" })
    .toString()
    .trim(),
);

function pasteVariant(pem: string, style: number): string {
  if (style === 0) return pem;
  if (style === 1) return `${pem.split("\n").join("\\n")}\\n`;
  if (style === 2) return pem.split("\n").join("");
  return `  ${pem}\n\n`;
}

test("161ab6875: any pasted PKCS#1 GitHub App key becomes an equivalent PKCS#8 key", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...pkcs1Keys),
      fc.integer({ min: 0, max: 3 }),
      (pkcs1, style) => {
        const out = ensurePkcs8PrivateKey(normalizePemKey(pasteVariant(pkcs1, style)));
        expect(out.startsWith("-----BEGIN PRIVATE KEY-----")).toBe(true);
        expect(out).not.toContain("RSA PRIVATE KEY");
        const parsed = createPrivateKey({ key: out, format: "pem", type: "pkcs8" });
        expect(parsed.export({ format: "pem", type: "pkcs1" }).toString().trim()).toBe(pkcs1);
        expect(parsed.export({ format: "pem", type: "pkcs8" }).toString().trim()).toBe(out);
      },
    ),
    { numRuns: 40 },
  );
});
