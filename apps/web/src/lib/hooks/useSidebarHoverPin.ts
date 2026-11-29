import { useQuery } from "convex/react";
import { api } from "@eva/backend";

/** Convex opt-in for the pin button and hover-to-open sidebar (false while flags load). */
export function useSidebarHoverPin(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.sidebarHoverPin === true;
}
