import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { ChatSourceArg } from "@/lib/components/sandbox/chatSource";

/** Artifacts created from this session / task / project chat. */
export function useSourceArtifacts(source: ChatSourceArg) {
  const artifacts = useQuery(api.artifacts.listForSource, { source });
  return { artifacts, artifactCount: artifacts?.length };
}
