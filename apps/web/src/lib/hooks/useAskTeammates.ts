import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function useAskTeammates(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.askTeammates === true;
}
