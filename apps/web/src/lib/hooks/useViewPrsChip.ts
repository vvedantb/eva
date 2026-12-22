import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function useViewPrsChip(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.viewPrsChip === true;
}
