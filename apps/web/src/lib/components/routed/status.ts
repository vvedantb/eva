import type { BadgeProps } from "@vvedantb/ui";
import {
  participantNames,
  routedSourceLabel,
  routedStatusLabel,
  routedStatusTone,
  type RoutedThreadStatus,
} from "@eva/shared/routedThreads";

export { participantNames };

export function statusLabel(status: RoutedThreadStatus): string {
  return routedStatusLabel(status);
}

export function statusBadgeVariant(status: RoutedThreadStatus): BadgeProps["variant"] {
  return routedStatusTone(status);
}

export const sourceLabel = routedSourceLabel;
