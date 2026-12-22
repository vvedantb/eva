import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReference } from "convex/server";
import { convexToJson } from "convex/values";
import { useHeldResult } from "@vvedantb/ui";

export function useHeldQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: Parameters<typeof useQuery<Query>>[1],
  holdKey?: string,
): ReturnType<typeof useQuery<Query>> {
  const result: ReturnType<typeof useQuery<Query>> = useQuery(query, args);
  return useHeldResult(
    result,
    args === "skip"
      ? null
      : (holdKey ?? JSON.stringify(convexToJson(args ?? {}))),
  );
}
