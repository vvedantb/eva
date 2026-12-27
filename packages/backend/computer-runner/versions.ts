import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as z from "zod/mini";

const FOLDER = join(tmpdir(), "eva-runner");
const MEMORY = join(FOLDER, "versions.json");
const MAX_STARTS = 3;

const memorySchema = z.object({
  trusted: z.nullable(z.string()),
  trial: z.nullable(z.object({ version: z.string(), starts: z.number() })),
});
type Memory = z.infer<typeof memorySchema>;

export function codeFile(version: string): string {
  return join(FOLDER, `${version}.mjs`);
}

function readMemory(): Memory {
  try {
    return memorySchema.parse(JSON.parse(readFileSync(MEMORY, "utf8")));
  } catch {
    return { trusted: null, trial: null };
  }
}

/** Written whole or not at all, because the computer can lose power. */
export function writeWhole(file: string, text: string): void {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(`${file}.part`, text);
  renameSync(`${file}.part`, file);
}

function remember(memory: Memory): void {
  writeWhole(MEMORY, JSON.stringify(memory));
}

export function isTrusted(version: string): boolean {
  return readMemory().trusted === version;
}

/** True when the version used up its starts, and an older one can do the work. */
export function isRefused(version: string): boolean {
  const { trusted, trial } = readMemory();
  if (trusted === null || trusted === version || !existsSync(codeFile(trusted))) return false;
  return trial?.version === version && trial.starts >= MAX_STARTS;
}

/**
 * The version to start now: the newest, or in place of a refused one the last
 * that reached Eva and Docker. The memory of both is in the container itself, so
 * it lasts through a restart.
 */
export function chooseVersion(newest: string): string {
  const { trusted } = readMemory();
  if (trusted === null || !isRefused(newest)) return newest;
  console.error(`Version ${newest} failed ${MAX_STARTS} times. Version ${trusted} runs in its place.`);
  return trusted;
}

export function countStart(version: string): void {
  const { trusted, trial } = readMemory();
  const starts = trial?.version === version ? trial.starts : 0;
  remember({ trusted, trial: { version, starts: starts + 1 } });
}

/** The running version works: a later one that fails gives way to it. */
export function trust(version: string): void {
  const { trusted } = readMemory();
  if (trusted === version) return;
  remember({ trusted: version, trial: null });
  if (trusted !== null) rmSync(codeFile(trusted), { force: true });
}
