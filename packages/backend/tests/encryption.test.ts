import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "bun:test";
import fc from "fast-check";
import { decryptValue, encryptValue } from "../convex/encryption";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const KEY = "0123456789abcdef".repeat(4);

beforeEach(() => stubEnv("ENCRYPTION_KEY", KEY));
afterEach(unstubAllEnvs);

function nodeSeal(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(KEY, "hex"), iv);
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `enc:${Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64")}`;
}

function nodeOpen(stored: string): string {
  const payload = Buffer.from(stored.slice(4), "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(KEY, "hex"),
    payload.subarray(0, 12),
  );
  decipher.setAuthTag(payload.subarray(-16));
  return Buffer.concat([
    decipher.update(payload.subarray(12, -16)),
    decipher.final(),
  ]).toString("utf8");
}

test("reads what Node wrote and writes what Node reads", async () => {
  await fc.assert(
    fc.asyncProperty(fc.string({ unit: "binary", maxLength: 300 }), async (text) => {
      expect(await decryptValue(nodeSeal(text))).toBe(text);
      expect(nodeOpen(await encryptValue(text))).toBe(text);
    }),
  );
  for (const text of ["", "\uFEFFstarts with a BOM", "a\r\nb\0c", "é".repeat(200_000)]) {
    expect(await decryptValue(nodeSeal(text))).toBe(text);
    expect(nodeOpen(await encryptValue(text))).toBe(text);
  }
});

test("opens a value stored before the move to WebCrypto", async () => {
  expect(
    await decryptValue("enc:mLhEMongW/jQBwm+K1VmXzNoW3rLPg1GpB0TwPBLFTYrz4QHNycjgzk="),
  ).toBe("sk-legacy-✓");
});

test("passes plain values through", async () => {
  expect(await decryptValue("plain")).toBe("plain");
  expect(await decryptValue("")).toBe("");
});

test("refuses a changed, cut or wrongly keyed value without showing it", async () => {
  const stored = nodeSeal("top-secret");
  const bytes = Buffer.from(stored.slice(4), "base64");
  for (const at of [0, 12, bytes.length - 1]) {
    const changed = Buffer.from(bytes);
    changed.writeUInt8(changed.readUInt8(at) ^ 1, at);
    await expect(decryptValue(`enc:${changed.toString("base64")}`)).rejects.toThrow();
  }
  for (const length of [0, 11, 12, 20, 27, bytes.length - 1]) {
    await expect(
      decryptValue(`enc:${bytes.subarray(0, length).toString("base64")}`),
    ).rejects.toThrow();
  }
  stubEnv("ENCRYPTION_KEY", "f".repeat(64));
  const error = await decryptValue(stored).catch((caught) => String(caught));
  expect(error).not.toContain("top-secret");
  expect(error).not.toContain("f".repeat(8));
});

test("accepts a key with a trailing newline, and names a missing or short key", async () => {
  const stored = nodeSeal("value");
  for (const key of [`${KEY}\n`, KEY.toUpperCase()]) {
    stubEnv("ENCRYPTION_KEY", key);
    expect(await decryptValue(stored)).toBe("value");
  }
  for (const key of ["", "abcd", KEY.slice(1), `zz${KEY}`, KEY + KEY]) {
    stubEnv("ENCRYPTION_KEY", key);
    await expect(decryptValue(stored)).rejects.toThrow("ENCRYPTION_KEY");
  }
});
