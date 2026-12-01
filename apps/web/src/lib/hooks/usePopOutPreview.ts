import { useQuery } from "convex/react";
import { api } from "@eva/backend";

/** Convex opt-in for the preview toolbar's "Pop out preview" button (false while flags load). */
export function usePopOutPreview(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.popOutPreview === true;
}
