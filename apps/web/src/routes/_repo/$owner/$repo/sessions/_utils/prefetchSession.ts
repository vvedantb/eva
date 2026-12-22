import { api, type Id } from "@eva/backend";
import {
  chatStreamingEntityId,
  transcriptLiveArgs,
  transcriptTailArgs,
} from "@eva/shared";
import { convex } from "@/lib/convex";
import { prefetchRepo, prewarm } from "@/lib/convexPrefetch";
import { parseRouteNumId } from "@/lib/numId";

async function prefetchTranscript(chatId: Id<"sessionChats">): Promise<void> {
  const tailArgs = transcriptTailArgs(chatId);
  prewarm(api.messages.listByParent, tailArgs);
  const tail = await convex.query(api.messages.listByParent, tailArgs);
  prewarm(api.messages.listByParent, transcriptLiveArgs(chatId, tail));
}

async function prefetchStream(entityId: string): Promise<void> {
  prewarm(api.streaming.live, { entityId });
  const live = await convex.query(api.streaming.live, { entityId });
  for (const chunkId of live?.chunkIds ?? []) {
    prewarm(api.streaming.steps, { chunkId });
  }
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
  await Promise.all([
    prefetchStream(chatStreamingEntityId(chat._id)),
    prefetchTranscript(chat._id),
  ]);
}
