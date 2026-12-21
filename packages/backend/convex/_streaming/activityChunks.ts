import { z } from "zod";

export const STEPS_PER_CHUNK = 8;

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
  if (steps === null || steps.length < STEPS_PER_CHUNK) {
    return { chunks: [], tail: activity };
  }
  const settled = steps.length - (steps.length % STEPS_PER_CHUNK);
  const chunks: string[] = [];
  for (let at = 0; at < settled; at += STEPS_PER_CHUNK) {
    chunks.push(JSON.stringify(steps.slice(at, at + STEPS_PER_CHUNK)));
  }
  return { chunks, tail: JSON.stringify(steps.slice(settled)) };
}

/** The step list that `splitActivity` split. */
export function joinActivity(chunks: readonly string[], tail: string): string {
  if (chunks.length === 0) return tail;
  const inner = [...chunks, tail]
    .map((list) => list.slice(1, -1))
    .filter((list) => list !== "");
  return `[${inner.join(",")}]`;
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
