import type { NeedsYouReason } from "./projectStatus";

/** Why work itself waits on the user. */
export type NeedsYouGroup = "question" | "failed";

export function needsYouGroupForProjectTask(
  reason: NeedsYouReason | undefined,
): NeedsYouGroup | undefined {
  switch (reason) {
    case "question":
      return "question";
    case "failed":
      return "failed";
    default:
      return undefined;
  }
}
