// oxlint-disable-next-line vvedantb/no-manual-memo -- The compiler skips a hook made in a factory, and useQueries loops on an unstable argument.
import { useMemo, useState } from "react";
import { api } from "@eva/backend";
import type {
  RequestForQueries,
  useQueries as convexUseQueries,
  useQuery as convexUseQuery,
} from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { joinActivity } from "./liveActivity";

type Live = NonNullable<FunctionReturnType<typeof api.streaming.live>>;
type LiveRow = Omit<
  Live,
  "pageIds" | "chunkIds" | "contentChunkIds"
> & { chunkIds: readonly string[]; contentChunkIds: readonly string[] };
type ChunkResults = ReturnType<typeof convexUseQueries>;
type StreamingActivity = FunctionReturnType<typeof api.streaming.get>;

function chunkQueries(chunkIds: Live["chunkIds"]): RequestForQueries {
  return Object.fromEntries(
    chunkIds.map((chunkId) => [
      chunkId,
      { query: api.streaming.steps, args: { chunkId } },
    ]),
  );
}

export function completedChunkIds(pageIds: readonly string[], results: ChunkResults) {
  const ids: Live["chunkIds"] = [];
  for (const pageId of pageIds) {
    const page: FunctionReturnType<typeof api.streaming.pageChunks> | Error | undefined = results[pageId];
    if (page instanceof Error) throw page;
    if (!page) return undefined;
    ids.push(...page);
  }
  return ids;
}

function loadedChunks(ids: readonly string[], results: ChunkResults) {
  const chunks: string[] = [];
  for (const id of ids) {
    const chunk = results[id];
    if (chunk instanceof Error) throw chunk;
    if (typeof chunk !== "string") return undefined;
    chunks.push(chunk);
  }
  return chunks;
}

/** The whole live output, or undefined until every chunk in it has loaded. */
export function assembleActivity(
  live: LiveRow | null | undefined,
  results: ChunkResults,
): StreamingActivity | undefined {
  if (!live) return live;
  const steps = loadedChunks(live.chunkIds, results);
  const text = loadedChunks(live.contentChunkIds, results);
  if (!steps || !text) return undefined;
  return {
    currentActivity: joinActivity(steps, live.tail),
    currentContent: text.join("") + live.currentContent,
    pendingQuestion: live.pendingQuestion,
  };
}

/**
 * Builds the hook that subscribes to an entity's live output. Each finished
 * chunk has its own subscription, so a new step sends only the end of the turn.
 * A new chunk id arrives before its text, so the last whole value shows until
 * both are in.
 */
export function streamingActivityHooks({
  useQuery,
  useQueries,
}: {
  useQuery: typeof convexUseQuery;
  useQueries: typeof convexUseQueries;
}) {
  return function useStreamingActivity(
    entityId: string | undefined,
  ): StreamingActivity | undefined {
    const head = useQuery(api.streaming.live, entityId ? { entityId } : "skip");
    const pageIds = head?.pageIds;
    const pageQueries = useMemo<RequestForQueries>(() => Object.fromEntries(
      (pageIds ?? []).map(pageId => [pageId, { query: api.streaming.pageChunks, args: { pageId } }]),
    ), [pageIds]);
    const pages = useQueries(pageQueries);
    const ready = useMemo(() => {
      if (!head || head.pageIds.length === 0) return head;
      const prefix = completedChunkIds(head.pageIds, pages);
      return prefix && { ...head, chunkIds: [...prefix, ...head.chunkIds] };
    }, [head, pages]);
    const [shown, setShown] = useState<{
      entityId: string | undefined;
      live: typeof ready;
      results: ChunkResults;
      activity: StreamingActivity | undefined;
    }>();
    const live = head && !ready && shown?.entityId === entityId ? shown?.live : ready;
    const chunkIds = live?.chunkIds;
    const contentIds = live?.contentChunkIds;
    const queries = useMemo(
      () => chunkQueries([...(chunkIds ?? []), ...(contentIds ?? [])]),
      [chunkIds, contentIds],
    );
    const results = useQueries(queries);
    if (
      shown &&
      shown.entityId === entityId &&
      shown.live === live &&
      shown.results === results
    ) {
      return shown.activity;
    }
    const assembled = assembleActivity(live, results);
    const waitsForChunk = live && assembled === undefined;
    const activity =
      waitsForChunk && shown?.entityId === entityId ? shown?.activity : assembled;
    setShown({ entityId, live, results, activity });
    return activity;
  };
}
