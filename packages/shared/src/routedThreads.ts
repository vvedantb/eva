import { ownerLabel, type OwnerLabelKind } from "./chatSourceLabel";

/** A routed thread's state (`routedThreads.status`). */
export type RoutedThreadStatus = "open" | "waiting_human" | "waiting_eva" | "resolved" | "cancelled";

/** The badge tone each status takes, on the web's badge variants. */
export type RoutedThreadTone = "secondary" | "warning" | "success" | "outline";

const STATUS_LABELS: Record<RoutedThreadStatus, string> = {
  open: "Open",
  waiting_human: "Needs reply",
  waiting_eva: "Answered",
  resolved: "Resolved",
  cancelled: "Cancelled",
};

const STATUS_TONES: Record<RoutedThreadStatus, RoutedThreadTone> = {
  open: "secondary",
  waiting_human: "warning",
  waiting_eva: "secondary",
  resolved: "success",
  cancelled: "outline",
};

/** Copy of the routed-question surfaces, the same on web and phone. */
export const ROUTED_COPY = {
  bannerTitle: "Waiting on teammates",
  questionFor: "Question for you",
  whyAsking: "Why Eva is asking",
  answerPlaceholder: "Your answer…",
  sendAnswer: "Send answer",
  resolve: "Resolve without answering",
  replySent: "Reply sent",
  replyFailed: "Couldn't send reply",
  resolveFailed: "Couldn't resolve",
  loading: "Loading question",
};

export function routedStatusLabel(status: RoutedThreadStatus): string {
  return STATUS_LABELS[status];
}

export function routedStatusTone(status: RoutedThreadStatus): RoutedThreadTone {
  return STATUS_TONES[status];
}

/**
 * One-line list of the people on a thread: names joined with commas, or the
 * first two plus a `+N` tail once there are more than three.
 */
export function participantNames(participants: readonly { name: string }[]): string {
  if (participants.length > 3) {
    const shown = participants
      .slice(0, 2)
      .map((participant) => participant.name)
      .join(", ");
    return `${shown} +${participants.length - 2}`;
  }
  return participants.map((participant) => participant.name).join(", ");
}

/** "Session #42", or just "Session" when the chat has no number. */
export function routedSourceLabel(thread: {
  sourceKind: OwnerLabelKind;
  sourceNumId?: number;
}): string {
  return ownerLabel(thread.sourceKind, thread.sourceNumId);
}
