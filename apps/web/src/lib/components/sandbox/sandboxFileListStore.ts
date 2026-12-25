import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";

type LoadedSandboxFileList = {
  kind: "loaded";
  root: string;
  paths: string[];
  truncated: boolean;
  version: number;
  isRefreshing: boolean;
};

type SettledSandboxFileList =
  | { kind: "not_running" }
  | { kind: "error"; message: string }
  | LoadedSandboxFileList;

export type SandboxFileListState =
  | { kind: "idle" }
  | { kind: "loading" }
  | SettledSandboxFileList;

type SandboxFileListResult = FunctionReturnType<
  typeof api.sandbox.listSandboxFiles
>;

const IDLE: SandboxFileListState = { kind: "idle" };
const states = new Map<string, SandboxFileListState>();
const listeners = new Set<() => void>();

export function subscribeSandboxFileLists(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function sandboxFileListState(key: string): SandboxFileListState {
  return states.get(key) ?? IDLE;
}

function publish(key: string, state: SandboxFileListState): void {
  if (state.kind === "idle") {
    states.delete(key);
  } else {
    states.set(key, state);
  }
  for (const listener of listeners) listener();
}

function pathsEqual(first: string[], second: string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

function nextListVersion(
  previous: SandboxFileListState,
  next: { root: string; paths: string[]; truncated: boolean },
): number {
  if (previous.kind !== "loaded") return 1;
  const unchanged =
    previous.root === next.root &&
    previous.truncated === next.truncated &&
    pathsEqual(previous.paths, next.paths);
  return unchanged ? previous.version : previous.version + 1;
}

function settledState(
  previous: SandboxFileListState,
  result: SandboxFileListResult,
): SettledSandboxFileList {
  if (result.status === "not_running") return { kind: "not_running" };
  const { root, paths, truncated } = result;
  return {
    kind: "loaded",
    root,
    paths,
    truncated,
    version: nextListVersion(previous, result),
    isRefreshing: false,
  };
}

/**
 * Loads the list, or refreshes a loaded one. Callers that arrive while a
 * request is in flight share it.
 */
export async function loadSandboxFileList(
  key: string,
  fetchList: () => Promise<SandboxFileListResult>,
): Promise<void> {
  const previous = sandboxFileListState(key);
  if (previous.kind === "loading") return;
  if (previous.kind === "loaded" && previous.isRefreshing) return;
  const request: SandboxFileListState =
    previous.kind === "loaded"
      ? { ...previous, isRefreshing: true }
      : { kind: "loading" };
  publish(key, request);
  const settled = await fetchList().then(
    (result) => settledState(previous, result),
    (error): SettledSandboxFileList => ({
      kind: "error",
      message: error instanceof Error ? error.message : "Failed to list files",
    }),
  );
  if (states.get(key) === request) publish(key, settled);
}

/**
 * Keeps a loaded list and forgets the rest, so the next open asks again. The
 * answer to a request still in flight is ignored.
 */
export function releaseSandboxFileList(key: string): void {
  const state = sandboxFileListState(key);
  if (state.kind === "idle") return;
  if (state.kind !== "loaded") {
    publish(key, IDLE);
  } else if (state.isRefreshing) {
    publish(key, { ...state, isRefreshing: false });
  }
}
