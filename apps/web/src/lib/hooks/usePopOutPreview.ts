import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function usePopOutPreview(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.popOutPreview === true;
}
