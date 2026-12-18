import { ownerLabel, type OwnerLabelKind } from "./chatSourceLabel";

export type RoutedThreadStatus = "open" | "waiting_human" | "waiting_eva" | "resolved" | "cancelled";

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

export function routedSourceLabel(thread: {
  sourceKind: OwnerLabelKind;
  sourceNumId?: number;
}): string {
  return ownerLabel(thread.sourceKind, thread.sourceNumId);
}
