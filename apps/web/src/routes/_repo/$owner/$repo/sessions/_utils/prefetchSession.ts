import { api } from "@eva/backend";
import {
  chatStreamingEntityId,
  transcriptLiveArgs,
  transcriptTailArgs,
} from "@eva/shared";
import { convex } from "@/lib/convex";
import { prefetchRepo, prewarm } from "@/lib/convexPrefetch";
import { parseRouteNumId } from "@/lib/numId";

export async function prefetchSession(params: {
  owner: string;
  repo: string;
  numId: string;
}): Promise<void> {
  const numId = parseRouteNumId(params.numId);
  if (numId === null) return;
  const repo = await prefetchRepo(params);
  if (!repo) return;
  const byNumId = { repoId: repo._id, numId };
  prewarm(api.sessions.getByNumId, byNumId);
  const session = await convex.query(api.sessions.getByNumId, byNumId);
  if (!session) return;
  const sessionId = session._id;
  prewarm(api.sessions.get, { id: sessionId });
  prewarm(api.sessionChats.resolveForSession, { sessionId });
  const chat = await convex.query(api.sessionChats.resolveForSession, {
    sessionId,
  });
  if (!chat) return;
  prewarm(api.queuedMessages.listByParent, { parentId: chat._id });
  prewarm(api.streaming.get, { entityId: chatStreamingEntityId(chat._id) });
  const tailArgs = transcriptTailArgs(chat._id);
  prewarm(api.messages.listByParent, tailArgs);
  const tail = await convex.query(api.messages.listByParent, tailArgs);
  prewarm(api.messages.listByParent, transcriptLiveArgs(chat._id, tail));
}
