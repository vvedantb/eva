import { generateKeyPairSync } from "node:crypto";
import { expect, test } from "bun:test";
import { redactSecrets } from "@eva/shared/redactSecrets";

test("redacts GitHub tokens, API keys, JWTs and URL userinfo", () => {
  expect(redactSecrets("auth ghp_abcdefghijklmnop")).toBe("auth ***");
  expect(redactSecrets("pat github_pat_11ABCDEFG_xyz")).toBe("pat ***");
  expect(redactSecrets("key sk-abcdefghijklmnopqrst")).toBe("key ***");
  expect(redactSecrets("id AKIAIOSFODNN7EXAMPLE")).toBe("id ***");
  expect(redactSecrets("Authorization: Bearer abc.def-ghi_0123456789xyz")).toBe(
    "Authorization: Bearer ***",
  );
  expect(
    redactSecrets("https://x-access-token:ghs_secretvalue@github.com/org/repo"),
  ).toBe("https://x-access-token:***@github.com/org/repo");
  expect(redactSecrets("https://git:supersecret@github.com/org/repo.git")).toBe(
    "https://git:***@github.com/org/repo.git",
  );
  expect(
    redactSecrets("token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.ok"),
  ).toBe("token ***");
});

test("catches URL-escaped GitHub tokens", () => {
  expect(redactSecrets("x-access-token%3Aghs_abc123%40github.com")).toBe(
    "x-access-token%3A***%40github.com",
  );
});

test("catches URL-escaped non-GitHub tokens", () => {
  expect(redactSecrets("x%3Ask-aaaaaaaaaaaaaaaaaaaa end")).toBe("x%3A*** end");
  expect(redactSecrets("x%3Agithub_pat_11ABCDEFGxyz")).toBe("x%3A***");
  expect(redactSecrets("x%3AAKIAIOSFODNN7EXAMPLE end")).toBe("x%3A*** end");
  expect(redactSecrets("x%3AeyJhbGciOiJIUzI1NiJ9.e30.ok")).toBe("x%3A***");
});

test("leaves ordinary text alone", () => {
  const text =
    "git push origin eva/branch failed: https://github.com/a/b (the bearer of bad news)";
  expect(redactSecrets(text)).toBe(text);
  const viteUrl = "GET http://localhost:5173/@fs/tmp/repo/src/main.tsx 200";
  expect(redactSecrets(viteUrl)).toBe(viteUrl);
});

const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const ec = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
const pems = [
  rsa.export({ type: "pkcs1", format: "pem" }),
  rsa.export({ type: "pkcs8", format: "pem" }),
  ec.export({ type: "pkcs8", format: "pem" }),
].map((pem) => pem.toString().trim());

function expectNoKeyLine(pem: string, shown: string): void {
  const redacted = redactSecrets(shown);
  for (const line of pem.split("\n").filter((part) => !part.startsWith("-----"))) {
    expect(redacted).not.toContain(line);
  }
}

test("hides private keys, however their lines are joined", () => {
  for (const pem of pems) {
    expectNoKeyLine(pem, `KEY='${pem}'\nNEXT=1`);
    expectNoKeyLine(pem, JSON.stringify({ key: pem }));
    expectNoKeyLine(pem, pem.split("\n").map((line, i) => `${i + 1}\t${line}`).join("\n"));
  }
});

test("hides a private key that lost its BEGIN line, and keeps the names around it", () => {
  for (const pem of pems) {
    const cut = pem.split("\n").slice(1);
    for (const joint of ["\n", " "]) {
      const shown = ["CLIENT_SECRET", ...cut, "WEBHOOK_SECRET"].join(joint);
      expectNoKeyLine(pem, shown);
      expect(redactSecrets(shown)).toContain("CLIENT_SECRET");
      expect(redactSecrets(shown)).toContain("WEBHOOK_SECRET");
    }
  }
});

test("hides the start of an RSA key that lost both markers", () => {
  for (const pem of pems.slice(0, 2)) {
    const head = pem.split("\n").slice(1, 6).join("\n");
    expectNoKeyLine(head, head);
  }
});

test("hides the private part of a JWK", () => {
  const jwk = ec.export({ format: "jwk" });
  expect(redactSecrets(JSON.stringify(jwk))).not.toContain(String(jwk.d));
});

test("leaves hashes, base64, public keys and code about keys alone", () => {
  const base64 = Buffer.from("plain text ".repeat(60)).toString("base64");
  for (const text of [
    "73b418013e080ab025ce256e8217a8a7b2dff6b8 fix\nd3203b6d20a23e652d6b894594714268d6ca64f5 feat",
    `${"a1b2c3d4".repeat(8)}\n${"0f9e8d7c".repeat(8)}`,
    base64,
    base64.replace(/(.{64})/g, "$1\n"),
    generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "pem" }).toString(),
    'if (!pem.includes("-----BEGIN PRIVATE KEY-----")) throw new Error("the -----END PRIVATE KEY----- line is missing");',
  ]) {
    expect(redactSecrets(text)).toBe(text);
  }
});

test("stays fast on a large base64 output", () => {
  const startedAt = performance.now();
  redactSecrets("QUJD".repeat(500_000));
  redactSecrets(`${"QUJD".repeat(16)}\n`.repeat(30_000));
  expect(performance.now() - startedAt).toBeLessThan(2_000);
});
