import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function useFloatingAgentBrowser(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.floatingAgentBrowser === true;
}
