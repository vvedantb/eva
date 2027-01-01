import { api } from "@eva/backend";
import { chatStreamingEntityId, transcriptRanges } from "@eva/shared";
import { convex } from "@/lib/convex";
import { prefetchRepo, prewarm } from "@/lib/convexPrefetch";
import { openTranscript } from "@/lib/hooks/useChatTranscript";
import { parseRouteNumId } from "@/lib/numId";

async function prefetchStream(entityId: string): Promise<void> {
  prewarm(api.streaming.live, { entityId });
  const live = await convex.query(api.streaming.live, { entityId });
  if (!live) return;
  for (const chunkId of [...live.chunkIds, ...live.contentChunkIds]) {
    prewarm(api.streaming.steps, { chunkId });
  }
  await Promise.all(live.pageIds.map(async pageId => {
    prewarm(api.streaming.pageChunks, { pageId });
    const ids = await convex.query(api.streaming.pageChunks, { pageId });
    for (const chunkId of ids ?? []) prewarm(api.streaming.steps, { chunkId });
  }));
}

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
  const { history, live } = transcriptRanges(openTranscript(chat._id));
  prewarm(api.messages.listByParent, history);
  prewarm(api.messages.listByParent, live);
  await prefetchStream(chatStreamingEntityId(chat._id));
}
