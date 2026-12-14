/**
 * One composer's submit lifecycle. A submit clears the input at once and runs
 * the upload and send in the background, so the input is free while the
 * message is in flight; `edited` records whether the user typed since, which
 * decides if a failure may put the sent text back.
 *
 * idle --submit--> uploading (files) | sending (no files)
 * uploading --uploaded--> sending
 * uploading | sending --edit--> same phase, edited
 * uploading | sending --settled--> idle
 *
 * `attempt` counts submits: events from an older attempt change nothing.
 */
export type ComposerPhase =
  | { kind: "idle"; attempt: number }
  | { kind: "uploading"; attempt: number; edited: boolean }
  | { kind: "sending"; attempt: number; edited: boolean };

export type ComposerEvent =
  | { type: "submit"; hasFiles: boolean }
  | { type: "edit" }
  | { type: "uploaded"; attempt: number }
  | { type: "settled"; attempt: number };

export const IDLE_COMPOSER: ComposerPhase = { kind: "idle", attempt: 0 };

/** The next phase, or the same object when the event does not apply. */
export function nextComposerPhase(
  phase: ComposerPhase,
  event: ComposerEvent,
): ComposerPhase {
  switch (event.type) {
    case "submit":
      if (phase.kind !== "idle") return phase;
      return {
        kind: event.hasFiles ? "uploading" : "sending",
        attempt: phase.attempt + 1,
        edited: false,
      };
    case "edit":
      if (phase.kind === "idle" || phase.edited) return phase;
      return { ...phase, edited: true };
    case "uploaded":
      if (phase.kind !== "uploading" || phase.attempt !== event.attempt) {
        return phase;
      }
      return { kind: "sending", attempt: phase.attempt, edited: phase.edited };
    case "settled":
      if (phase.kind === "idle" || phase.attempt !== event.attempt) {
        return phase;
      }
      return { kind: "idle", attempt: phase.attempt };
  }
}

/** A failed attempt may restore its text only into an input nobody touched. */
export function mayRestoreDraft(phase: ComposerPhase, attempt: number): boolean {
  return phase.kind !== "idle" && phase.attempt === attempt && !phase.edited;
}
