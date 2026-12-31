import { base64ToBytes, bytesToBase64 } from "@vvedantb/server";

const ALGORITHM = "AES-GCM";
const IV_LENGTH = 12;
const PREFIX = "enc:";

function getKey(usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex) {
    throw new Error(
      "ENCRYPTION_KEY environment variable is not set. " +
        "Set it via: npx convex env set ENCRYPTION_KEY <64-char-hex-string>",
    );
  }
  const leadingPairs = /^(?:[0-9a-f]{2})*/i.exec(hex)?.[0].match(/../g) ?? [];
  if (leadingPairs.length !== 32) {
    throw new Error(
      `ENCRYPTION_KEY must be 64 hex characters (32 bytes). Got ${hex.length} hex chars.`,
    );
  }
  const bytes = Uint8Array.from(leadingPairs, (pair) => parseInt(pair, 16));
  return crypto.subtle.importKey("raw", bytes, ALGORITHM, false, [usage]);
}

/** Encrypts a plaintext string using AES-256-GCM, returning a base64-encoded "enc:" prefixed string. */
export async function encryptValue(plaintext: string): Promise<string> {
  const key = await getKey("encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: ALGORITHM, iv },
      key,
      new TextEncoder().encode(plaintext),
    ),
  );
  const payload = new Uint8Array(IV_LENGTH + sealed.length);
  payload.set(iv);
  payload.set(sealed, IV_LENGTH);
  return PREFIX + bytesToBase64(payload);
}

/** Decrypts an "enc:" prefixed AES-256-GCM ciphertext back to plaintext. Passes through non-prefixed strings unchanged. */
export async function decryptValue(stored: string): Promise<string> {
  if (!stored.startsWith(PREFIX)) {
    return stored;
  }
  const key = await getKey("decrypt");
  const payload = Uint8Array.from(base64ToBytes(stored.slice(PREFIX.length)));
  const plaintext = await crypto.subtle.decrypt(
    { name: ALGORITHM, iv: payload.subarray(0, IV_LENGTH) },
    key,
    payload.subarray(IV_LENGTH),
  );
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(plaintext);
}
