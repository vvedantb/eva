import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import type { ActivityLayout } from "@vvedantb/ui";

export function useActivityLayout(): ActivityLayout {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.claudeStyleActivity === true && !flags.messagingChat
    ? "inline"
    : "folded";
}
