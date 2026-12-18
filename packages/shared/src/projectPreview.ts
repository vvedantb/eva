import type { Doc } from "@eva/backend";
import type { SandboxStatus } from "./sandboxStatus";

export type ProjectPreviewSync = NonNullable<Doc<"projects">["preview"]>;

export type ProjectPreviewState =
  | { kind: "off" }
  | { kind: "paused"; commit: string | null }
  | { kind: "starting" }
  | { kind: "syncing"; commit: string | null }
  | { kind: "ready"; commit: string }
  | { kind: "failed"; commit: string | null; logTail: string };

export function projectPreviewState(
  session: { status: SandboxStatus; sandboxError?: string } | null,
  sync: ProjectPreviewSync | undefined,
): ProjectPreviewState {
  if (session === null) return { kind: "off" };
  const commit = sync?.commit ?? null;
  switch (session.status) {
    case "starting":
      return { kind: "starting" };
    case "stopping":
      return { kind: "paused", commit };
    case "closed":
      return session.sandboxError
        ? { kind: "failed", commit, logTail: session.sandboxError }
        : { kind: "paused", commit };
    case "active":
      if (sync === undefined) return { kind: "syncing", commit: null };
      switch (sync.kind) {
        case "syncing":
          return { kind: "syncing", commit };
        case "ready":
          return { kind: "ready", commit: sync.commit };
        case "failed":
          return { kind: "failed", commit, logTail: sync.logTail };
      }
  }
}

export function projectPreviewCanStart(project: {
  archivedAt?: number;
  completedAt?: number;
}): boolean {
  return project.archivedAt === undefined && project.completedAt === undefined;
}

export const PROJECT_PREVIEW_TAB = "preview";
export const PROJECT_PREVIEW_TAB_LABEL = "Preview";

export const PROJECT_PREVIEW_START_LABEL = "Start";
export const PROJECT_PREVIEW_RETRY_LABEL = "Retry";
export const PROJECT_PREVIEW_FAILED_LABEL = "The preview failed";

export type ProjectPreviewPanel =
  | { kind: "start"; label: string }
  | { kind: "loading"; label: string }
  | { kind: "failed"; logTail: string }
  | { kind: "ready" };

export function projectPreviewPanel(
  state: ProjectPreviewState,
): ProjectPreviewPanel {
  switch (state.kind) {
    case "off":
      return { kind: "start", label: "Preview the project branch" };
    case "paused":
      return { kind: "start", label: "The preview is asleep" };
    case "starting":
      return { kind: "loading", label: "Starting preview..." };
    case "syncing":
      return { kind: "loading", label: "Preparing preview..." };
    case "failed":
      return { kind: "failed", logTail: state.logTail };
    case "ready":
      return { kind: "ready" };
  }
}

export const PROJECT_PREVIEW_LOG_TAIL_LINES = 40;
export const PROJECT_PREVIEW_LOG_TAIL_MAX_CHARS = 4000;

export function previewLogTail(text: string): string {
  const lines = text.replace(/\s+$/, "").split("\n");
  const tail = lines.slice(-PROJECT_PREVIEW_LOG_TAIL_LINES).join("\n");
  return tail.length > PROJECT_PREVIEW_LOG_TAIL_MAX_CHARS
    ? tail.slice(-PROJECT_PREVIEW_LOG_TAIL_MAX_CHARS)
    : tail;
}
