import { z } from "zod";

export const STEPS_PER_CHUNK = 8;
const MAX_TAIL_BYTES = 2048;
const encoder = new TextEncoder();

const stepListSchema = z.array(z.looseObject({}));

function parseSteps(activity: string) {
  try {
    return stepListSchema.safeParse(JSON.parse(activity)).data ?? null;
  } catch {
    return null;
  }
}

/**
 * Splits a serialized step list into full chunks and the steps after them.
 * Chunks follow step positions, so a new, changed or trimmed step alters only
 * its own chunk. Text that is not a step list stays whole in `tail`.
 */
export function splitActivity(activity: string): {
  chunks: string[];
  tail: string;
} {
  const steps = parseSteps(activity);
  if (steps === null) {
    return { chunks: [], tail: activity };
  }
  const settled = steps.length - (steps.length % STEPS_PER_CHUNK);
  const chunks: string[] = [];
  for (let at = 0; at < settled; at += STEPS_PER_CHUNK) {
    chunks.push(JSON.stringify(steps.slice(at, at + STEPS_PER_CHUNK)));
  }
  // Keep full groups stable. Spill only the oversized prefix of the last
  // group, so appending a small step leaves the large one untouched.
  let start = settled;
  let bytes = 2;
  for (let i = settled; i < steps.length; i++) {
    bytes += encoder.encode(JSON.stringify(steps[i])).length + (i > start ? 1 : 0);
    if (bytes <= MAX_TAIL_BYTES) continue;
    chunks.push(JSON.stringify(steps.slice(start, i + 1)));
    start = i + 1;
    bytes = 2;
  }
  return { chunks, tail: start === 0 ? activity : JSON.stringify(steps.slice(start)) };
}

const TEXT_CHUNK_LENGTH = 2048;

export function splitContent(content: string) {
  const chunks: string[] = [];
  let start = 0;
  while (content.length - start >= TEXT_CHUNK_LENGTH) {
    let end = start + TEXT_CHUNK_LENGTH;
    const last = content.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end--;
    chunks.push(content.slice(start, end));
    start = end;
  }
  return { chunks, tail: content.slice(start) };
}

/** A short fingerprint that tells whether a stored chunk still matches. */
export async function hashChunk(chunk: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(chunk),
  );
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
