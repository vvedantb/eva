import type { Doc } from "@eva/backend";
import {
  PREVIEW_ASLEEP_LABEL,
  PREVIEW_WAITING_LABEL,
  type SandboxStatus,
} from "./sandboxStatus";

/** A project preview's last sync, as the backend stores it (`projects.preview`). */
export type ProjectPreviewSync = NonNullable<Doc<"projects">["preview"]>;

/**
 * What a project's shared preview is doing. One union, so a preview cannot be
 * both ready and failing:
 *
 *   off       never started
 *   paused    the sandbox sleeps (idle pause or a stop); `commit` ran last
 *   stopped   the person pressed Stop: it stays stopped until they press Start
 *   starting  the sandbox boots
 *   syncing   pulling the branch and restarting its background commands
 *   ready     runs `commit`
 *   failed    the start or sync of `commit` failed; `logTail` holds the last log lines
 */
export type ProjectPreviewState =
  | { kind: "off" }
  | { kind: "paused"; commit: string | null }
  | { kind: "stopped"; commit: string | null }
  | { kind: "starting" }
  | { kind: "syncing"; commit: string | null }
  | { kind: "ready"; commit: string }
  | { kind: "failed"; commit: string | null; logTail: string };

/**
 * The preview's sandbox lifecycle (its session) joined with its last sync.
 * A failed start leaves the session closed with `sandboxError`: that reads as
 * failed, not paused. An active sandbox with no sync yet is syncing: every
 * start ends in a sync. `stoppedByPerson` (the Stop item) turns a stopped or
 * stopping sandbox into `stopped`, not `paused`.
 */
export function projectPreviewState(
  session: { status: SandboxStatus; sandboxError?: string } | null,
  sync: ProjectPreviewSync | undefined,
  stoppedByPerson: boolean,
): ProjectPreviewState {
  if (session === null) return { kind: "off" };
  const commit = sync?.commit ?? null;
  const asleep: ProjectPreviewState = stoppedByPerson
    ? { kind: "stopped", commit }
    : { kind: "paused", commit };
  switch (session.status) {
    case "starting":
      return { kind: "starting" };
    case "stopping":
      return asleep;
    case "closed":
      return session.sandboxError
        ? { kind: "failed", commit, logTail: session.sandboxError }
        : asleep;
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

/** A Done or deleted project has no preview, so its tab has no Start. */
export function projectPreviewCanStart(project: {
  archivedAt?: number;
  completedAt?: number;
}): boolean {
  return project.archivedAt === undefined && project.completedAt === undefined;
}

/**
 * Whether the Preview tab starts the preview by itself: it shows, the preview
 * is off or paused (never stopped by the person, never failed: Retry stays manual, so a broken preview does
 * not loop), the project can start, and the person's idle-pause setting is on
 * (the same switch that auto-wakes session sandboxes; `undefined` is loading).
 * The hosts call `projects.startPreview` when this turns true: starting and
 * syncing turn it false, so one tab open starts once.
 */
export function projectPreviewAutoStart({
  state,
  canStart,
  shown,
  idlePauseMode,
}: {
  state: ProjectPreviewState;
  canStart: boolean;
  shown: boolean;
  idlePauseMode: "on" | "off" | undefined;
}): boolean {
  return (
    shown &&
    canStart &&
    idlePauseMode === "on" &&
    (state.kind === "off" || state.kind === "paused")
  );
}

/**
 * The project panel's Preview tab (the project branch in its own sandbox):
 * its web panel path segment (`/projects/P/eva/preview`) and the phone
 * `?tab=` value.
 */
export const PROJECT_PREVIEW_TAB = "preview";
export const PROJECT_PREVIEW_TAB_LABEL = "Preview";

export const PROJECT_PREVIEW_FAILED_LABEL = "The preview failed";

/**
 * What the Preview tab shows for a state, on the web and the phone, as the
 * session Preview tab does: the asleep screen with "Wake up Eva" (off or
 * paused; `starting` once the sandbox boots, the button then reads
 * "Starting..."), the waiting screen (syncing), the last log lines with a
 * retry button (failed), or the running app (ready). The wake and retry
 * buttons call `projects.startPreview`. Off or paused also starts by itself,
 * see `projectPreviewAutoStart`.
 */
export type ProjectPreviewPanel =
  | { kind: "asleep"; label: string; starting: boolean }
  | { kind: "waiting"; label: string }
  | { kind: "failed"; logTail: string }
  | { kind: "ready" };

export function projectPreviewPanel(
  state: ProjectPreviewState,
): ProjectPreviewPanel {
  switch (state.kind) {
    case "off":
    case "paused":
    case "stopped":
      return { kind: "asleep", label: PREVIEW_ASLEEP_LABEL, starting: false };
    case "starting":
      return { kind: "asleep", label: PREVIEW_ASLEEP_LABEL, starting: true };
    case "syncing":
      return { kind: "waiting", label: PREVIEW_WAITING_LABEL };
    case "failed":
      return { kind: "failed", logTail: state.logTail };
    case "ready":
      return { kind: "ready" };
  }
}

/** How many log lines a failed sync keeps, and the cap on their length. */
export const PROJECT_PREVIEW_LOG_TAIL_LINES = 40;
export const PROJECT_PREVIEW_LOG_TAIL_MAX_CHARS = 4000;

/** The last lines of `text`, capped for storage and for a coordinator wake. */
export function previewLogTail(text: string): string {
  const lines = text.replace(/\s+$/, "").split("\n");
  const tail = lines.slice(-PROJECT_PREVIEW_LOG_TAIL_LINES).join("\n");
  return tail.length > PROJECT_PREVIEW_LOG_TAIL_MAX_CHARS
    ? tail.slice(-PROJECT_PREVIEW_LOG_TAIL_MAX_CHARS)
    : tail;
}
