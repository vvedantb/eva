import { z } from "zod";

export const STEPS_PER_CHUNK = 8;
const MAX_TAIL_BYTES = 896;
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
 * Seal each group at eight steps or when its output fills the byte budget.
 * The eight-step boundaries stay fixed even if an earlier tool is edited.
 * A sealed group never needs to be merged again when another step arrives.
 */
export function splitActivity(activity: string): {
  chunks: string[];
  tail: string;
} {
  const { pages, chunks, tail } = splitActivityPages(activity);
  return { chunks: pages.flat().concat(chunks), tail };
}

/**
 * Page boundaries are step positions. Editing an early step can change the
 * number of chunks in its page without shifting every later chunk id. Stable
 * pages only cost one reference and a fingerprint on subsequent beats, and the
 * existing chunk ids are promoted when a page fills, so subscribers keep their data.
 */
export function splitActivityPages(activity: string) {
  const steps = parseSteps(activity);
  const pages: string[][] = [];
  let chunks: string[] = [];
  if (steps === null) return { pages, chunks, tail: activity };
  let start = 0;
  let bytes = 2;
  for (let i = 0; i < steps.length; i++) {
    bytes += encoder.encode(JSON.stringify(steps[i])).length + (i > start ? 1 : 0);
    if (bytes <= MAX_TAIL_BYTES && (i + 1) % STEPS_PER_CHUNK !== 0) continue;
    chunks.push(JSON.stringify(steps.slice(start, i + 1)));
    if ((i + 1) % (STEPS_PER_CHUNK * 3) === 0) {
      pages.push(chunks);
      chunks = [];
    }
    start = i + 1;
    bytes = 2;
  }
  return { pages, chunks, tail: start === 0 ? activity : JSON.stringify(steps.slice(start)) };
}

const TEXT_CHUNK_LENGTH = 2048;
const TEXT_PREFIX = [1024, 1024, 1024, 1024];
const ACTIVITY_PREFIX = [512, 1024, 1280, 1280];

/** Move repeated tool narration off the live row earlier. Both layouts align at 4 KiB of ASCII text. */
export function splitContent(content: string, hasActivity: boolean) {
  const prefix = hasActivity ? ACTIVITY_PREFIX : TEXT_PREFIX;
  const chunks: string[] = [];
  let start = 0;
  while (start < content.length) {
    const length = prefix[chunks.length] ?? TEXT_CHUNK_LENGTH;
    if (content.length - start < length) break;
    let end = start + length;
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
