import { api } from "@eva/backend";
import {
  olderTranscriptArgs,
  transcriptLiveArgs,
  transcriptTailArgs,
} from "@eva/shared";
import { useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useState } from "react";

type TranscriptParentId = FunctionArgs<typeof api.messages.listByParent>["parentId"];
type TranscriptMessage = FunctionReturnType<typeof api.messages.listByParent>[number];

type OlderState = { parentId: TranscriptParentId | undefined; steps: number };

type Reach = { parentId: TranscriptParentId; search: string } | { parentId: TranscriptParentId; messageId: string };

/**
 * A chat's transcript as the web loads it (`useChatTranscript` and
 * `useOlderTranscript` in apps/web, plan in `@eva/shared`): the newest 30
 * messages first, then live `since` the oldest of them, and older history in
 * pages that double (50, 100, 200, 400, then the rest) when the reader
 * scrolls up (`loadOlder`). Before, the phone read the whole chat at once
 * (about 3.2 MB for 400 messages).
 *
 * `hasOlder` is undefined until it is known whether history sits above the
 * loaded rows: while the transcript or the server's probe loads. A new page keeps the previous older rows painted until it
 * lands, so nothing above the view jumps. `reachSearch` is the web find
 * query's reach: the oldest older message that matches
 * (`messages.searchOlderByParent`) and every page down to it load, so Find in
 * chat counts the whole chat; an empty query stops it. `reachMessage` loads
 * every page down to one message (Preview comments' View in chat), and
 * `isReaching` is true until a reach target is loaded or out of range.
 */
export function useChatTranscript(parentId: TranscriptParentId | undefined) {
  const [liveArgs, setLiveArgs] = useState<ReturnType<typeof transcriptLiveArgs<TranscriptParentId>> | undefined>(
    undefined,
  );
  const ownLiveArgs = parentId && liveArgs?.parentId === parentId ? liveArgs : undefined;
  const live = useQuery(api.messages.listByParent, ownLiveArgs ?? "skip");
  const tail = useQuery(api.messages.listByParent, parentId && live === undefined ? transcriptTailArgs(parentId) : "skip");
  if (parentId && tail !== undefined && ownLiveArgs === undefined) {
    setLiveArgs(transcriptLiveArgs(parentId, tail));
  }
  const rows = live ?? tail;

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
    reachMessage: (messageId: string) => {
      if (!parentId) return;
      setReach({ parentId, messageId });
    },
    isReaching: ownReach !== null,
  };
}
