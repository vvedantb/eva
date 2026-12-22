import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { ChatSourceArg } from "@/lib/components/sandbox/chatSource";

export function useSourceDocuments(source: ChatSourceArg) {
  const docs = useQuery(api.docs.listForSource, { source });
  return { docs, documentCount: docs?.length };
}
