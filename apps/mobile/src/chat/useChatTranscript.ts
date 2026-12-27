import { api } from "@eva/backend";
import {
  nextTranscriptFeed,
  olderTranscriptArgs,
  transcriptOpenArgs,
  transcriptRanges,
  type TranscriptFeed,
} from "@eva/shared";
import { useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useMemo, useState } from "react";

type TranscriptParentId = FunctionArgs<typeof api.messages.listByParent>["parentId"];
type TranscriptMessage = FunctionReturnType<typeof api.messages.listByParent>[number];

type Feed = TranscriptFeed<TranscriptParentId, TranscriptMessage>;

function openFeed(parentId: TranscriptParentId): Feed {
  return { args: transcriptOpenArgs(parentId, Date.now()), rows: undefined };
}

type OlderState = { parentId: TranscriptParentId | undefined; steps: number };

type Reach = { parentId: TranscriptParentId; search: string } | { parentId: TranscriptParentId; messageId: string };

export function useChatTranscript(parentId: TranscriptParentId | undefined) {
  const [feed, setFeed] = useState(() => (parentId ? openFeed(parentId) : undefined));
  if (parentId && feed?.args.parentId !== parentId) setFeed(openFeed(parentId));
  const own = parentId && feed?.args.parentId === parentId ? feed : undefined;
  const ranges = own ? transcriptRanges(own.args) : undefined;
  const history = useQuery(api.messages.listByParent, ranges?.history ?? "skip");
  const live = useQuery(api.messages.listByParent, ranges?.live ?? "skip");
  const result = useMemo(
    () => history && live ? [...history, ...live] : undefined,
    [history, live],
  );
  if (own && result !== undefined && result !== own.rows) setFeed(nextTranscriptFeed(own, result));
  const rows = own?.rows;

  const [older, setOlder] = useState<OlderState>({ parentId: undefined, steps: 0 });
  const steps = older.parentId === parentId ? older.steps : 0;
  const before = rows?.[0]?._creationTime;
  const olderArgs = parentId && before !== undefined && steps > 0 ? olderTranscriptArgs(parentId, before, steps) : "skip";
  const loaded = useQuery(api.messages.listByParent, olderArgs);
  const [held, setHeld] = useState<{ parentId: TranscriptParentId | undefined; rows: TranscriptMessage[] | undefined }>({
    parentId: undefined,
    rows: undefined,
  });
  if (loaded !== undefined && (held.rows !== loaded || held.parentId !== parentId)) {
    setHeld({ parentId, rows: loaded });
  }
  const heldOlder = held.parentId === parentId ? held.rows : undefined;

  const probe = useQuery(
    api.messages.hasMessagesBefore,
    parentId && before !== undefined && steps === 0 ? { parentId, before } : "skip",
  );
  const requested = olderArgs === "skip" ? 0 : (olderArgs.tail ?? Number.POSITIVE_INFINITY);
  const exhausted = loaded !== undefined && loaded.length < requested;
  const hasOlder = rows === undefined ? undefined : before === undefined ? false : steps === 0 ? probe : !exhausted;
  const isLoadingOlder = olderArgs !== "skip" && loaded === undefined;

  const olderRows =
    heldOlder === undefined || before === undefined ? [] : heldOlder.filter((message) => message._creationTime < before);
  const messages = rows === undefined ? undefined : olderRows.length > 0 ? [...olderRows, ...rows] : rows;

  const [reach, setReach] = useState<Reach | null>(null);
  const ownReach = reach !== null && reach.parentId === parentId ? reach : null;
  const firstLoaded = messages?.[0]?._creationTime;
  const searchHit = useQuery(
    api.messages.searchOlderByParent,
    parentId && hasOlder && ownReach !== null && "search" in ownReach && firstLoaded !== undefined
      ? { parentId, query: ownReach.search, before: firstLoaded }
      : "skip",
  );
  if (parentId && ownReach !== null && messages !== undefined && !isLoadingOlder) {
    if (!hasOlder) setReach(null);
    else if ("search" in ownReach) {
      if (searchHit === null) setReach(null);
      else if (searchHit !== undefined) setReach({ parentId, messageId: searchHit });
    } else if (messages.some((message) => message._id === ownReach.messageId)) setReach(null);
    else setOlder({ parentId, steps: steps + 1 });
  }

  return {
    messages,
    hasOlder,
    isLoadingOlder,
    loadOlder: () => {
      if (!parentId || !hasOlder || isLoadingOlder) return;
      setOlder({ parentId, steps: steps + 1 });
    },
    reachSearch: (query: string) => {
      if (!parentId) return;
      setReach(query.trim() === "" ? null : { parentId, search: query });
    },
  };
}
