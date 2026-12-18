import { useState } from "react";
import { api } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useHeldResult } from "@vvedantb/ui";
import {
  olderTranscriptArgs,
  transcriptLiveArgs,
  transcriptTailArgs,
} from "@eva/shared";
import { useLinkedMessageId } from "@/lib/components/chat/messageLink";
import { useHeldQuery } from "./useHeldQuery";

export type TranscriptParentId = FunctionArgs<
  typeof api.messages.listByParent
>["parentId"];

export type TranscriptMessage = FunctionReturnType<
  typeof api.messages.listByParent
>[number];

export function useChatTranscript(parentId: TranscriptParentId | "skip") {
  const skipped = parentId === "skip";
  const [liveArgs, setLiveArgs] = useState<
    ReturnType<typeof transcriptLiveArgs<TranscriptParentId>> | undefined
  >(undefined);
  const ownArgs =
    !skipped && liveArgs?.parentId === parentId ? liveArgs : undefined;
  const live = useQuery(api.messages.listByParent, ownArgs ?? "skip");
  const tail = useQuery(
    api.messages.listByParent,
    skipped || ownArgs !== undefined ? "skip" : transcriptTailArgs(parentId),
  );
  if (!skipped && tail !== undefined && ownArgs === undefined) {
    setLiveArgs(transcriptLiveArgs(parentId, tail));
  }
  return useHeldResult(live ?? tail, skipped ? null : parentId);
}

export type TranscriptReach = { messageId: string } | { search: string };

interface OlderState {
  parentId: TranscriptParentId | undefined;
  steps: number;
  reach: TranscriptReach | undefined;
}

export function useOlderTranscript({
  parentId,
  live,
  active,
}: {
  parentId: TranscriptParentId | "skip";
  live: TranscriptMessage[] | undefined;
  active: boolean;
}) {
  const skipped = parentId === "skip";
  const [state, setState] = useState<OlderState>({
    parentId: undefined,
    steps: 0,
    reach: undefined,
  });
  if (!skipped && state.parentId !== parentId) {
    setState({ parentId, steps: 0, reach: undefined });
  }
  const own =
    skipped || state.parentId === parentId
      ? state
      : { parentId, steps: 0, reach: undefined };

  const before = live?.[0]?._creationTime;
  const args =
    skipped || before === undefined || own.steps === 0
      ? "skip"
      : olderTranscriptArgs(parentId, before, own.steps);
  const loaded = useQuery(api.messages.listByParent, args);
  const heldOlder = useHeldResult(loaded, skipped ? null : parentId);
  const older = skipped ? undefined : heldOlder;
  const probeArgs =
    skipped || before === undefined || own.steps > 0
      ? "skip"
      : { parentId, before };
  const probe = useHeldQuery(api.messages.hasMessagesBefore, probeArgs);
  const requested =
    args === "skip" ? 0 : (args.tail ?? Number.POSITIVE_INFINITY);
  const exhausted = loaded !== undefined && loaded.length < requested;
  const hasOlder =
    live === undefined
      ? undefined
      : before === undefined
        ? false
        : own.steps === 0
          ? probe
          : !exhausted;
  const isLoading =
    (args !== "skip" && loaded === undefined) ||
    (probeArgs !== "skip" && probe === undefined);

  const olderRows =
    older === undefined || before === undefined
      ? []
      : older.filter((message) => message._creationTime < before);
  const messages =
    live === undefined
      ? undefined
      : olderRows.length > 0
        ? [...olderRows, ...live]
        : live;

  const firstLoaded = messages?.[0]?._creationTime;
  const searchArgs =
    !skipped &&
    hasOlder &&
    own.reach !== undefined &&
    "search" in own.reach &&
    firstLoaded !== undefined
      ? { parentId, query: own.reach.search, before: firstLoaded }
      : "skip";
  const searchHit = useQuery(api.messages.searchOlderByParent, searchArgs);

  const linkedId = useLinkedMessageId();
  const linkedReach: TranscriptReach | undefined =
    active && linkedId !== null ? { messageId: linkedId } : undefined;
  const reach = own.reach ?? linkedReach;
  if (!skipped && reach !== undefined && messages !== undefined && !isLoading) {
    const clear = () => {
      if (own.reach !== undefined) setState({ ...own, reach: undefined });
    };
    if (!hasOlder) {
      clear();
    } else if ("search" in reach) {
      if (searchHit === null) clear();
      else if (searchHit !== undefined) {
        setState({ ...own, reach: { messageId: searchHit } });
      }
    } else if (messages.some((message) => message._id === reach.messageId)) {
      clear();
    } else {
      setState({ ...own, steps: own.steps + 1 });
    }
  }

  const loadOlder = () => {
    setState((current) => ({ ...current, steps: current.steps + 1 }));
  };
  const reachHistory = (target: TranscriptReach) => {
    setState((current) => ({ ...current, reach: target }));
  };

  return {
    messages,
    hasOlder,
    isLoading,
    isReaching: own.reach !== undefined,
    loadOlder,
    reach: reachHistory,
  };
}
