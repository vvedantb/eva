import { useQueries, useQuery } from "convex-helpers/react/cache/hooks";
import { streamingActivityHooks } from "@eva/shared/streamingActivityHooks";

export const useStreamingActivity = streamingActivityHooks({
  useQuery,
  useQueries,
});
