import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function useViewVercelDeployment(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.viewVercelDeployment === true;
}
