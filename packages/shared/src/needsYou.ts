import type { NeedsYouReason } from "./projectStatus";

/** Why work itself waits on the user. */
export type NeedsYouGroup = "question" | "review" | "failed";

export function needsYouGroupForProjectTask(
  reason: NeedsYouReason | undefined,
): NeedsYouGroup | undefined {
  switch (reason) {
    case "question":
      return "question";
    case "review":
      return "review";
    case "failed":
      return "failed";
    default:
      return undefined;
  }
}

export function needsYouGroupForSession(session: {
  prState?: string;
}): NeedsYouGroup | undefined {
  return session.prState === "open" ? "review" : undefined;
}
