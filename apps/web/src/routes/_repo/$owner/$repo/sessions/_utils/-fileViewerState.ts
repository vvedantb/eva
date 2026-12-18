
import type { MediaFile } from "./-fileViewerMedia";

export type LoadedPayload =
  | { kind: "loaded"; content: string; truncated: boolean }
  | { kind: "media"; media: MediaFile; dataUrl: string };

export type ViewerState =
  | { kind: "empty" }
  | { kind: "loading" }
  | { kind: "not_running" }
  | { kind: "not_found" }
  | { kind: "binary" }
  | { kind: "too_large"; size: number }
  | { kind: "error"; message: string }
  | LoadedPayload;

export function fileCacheKey(sandboxId: string, path: string): string {
  return `${sandboxId} ${path}`;
}

export function formatBytes(size: number): string {
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

export function editBlockedReason(
  state: ViewerState,
  canWrite: boolean,
): string | null {
  if (!canWrite) return "Wake Eva up to edit files";
  if (state.kind === "media") return "Media files are read-only here";
  if (state.kind === "binary") return "Binary files are read-only";
  if (state.kind !== "loaded") return "Wait for the file to load";
  if (state.truncated) return "Files over 512 KB are read-only";
  return null;
}
