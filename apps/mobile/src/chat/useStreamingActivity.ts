import { useQueries, useQuery } from "convex/react";
import { streamingActivityHooks } from "@eva/shared/streamingActivityHooks";

export const useStreamingActivity = streamingActivityHooks({
  useQuery,
  useQueries,
});
