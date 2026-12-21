import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { getAIModelProvider } from "../_validators/aiModels";

export type HeldContext = {
  summaryHash?: string;
  tableHash?: string;
  rulesHash?: string;
  briefHash?: string;
  repoPromptHash?: string;
  instructionsHash?: string;
  platformHash?: string;
  taskBriefHash?: string;
};

export const SUMMARY_UNCHANGED_LINE =
  "Project summary unchanged since your last turn.";
export const TABLE_UNCHANGED_LINE =
  "Task table unchanged since your last turn.";
export const BOTH_UNCHANGED_LINE =
  'Summary and task table unchanged since your last turn: use the copies earlier in this conversation. If you cannot see them, call get_eva_doc for the summary and list_agents with scope "project" for the tasks.';

const CONTEXT_LOSS_NOTICES = ["Context compacted", "Earlier context lost"];
const ASSISTANT_ROWS_SCANNED = 30;

export function fingerprint(text: string): string {
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    fnv = Math.imul(fnv ^ code, 0x01000193);
    djb = Math.imul(djb, 33) ^ code;
  }
  return `${(fnv >>> 0).toString(36)}-${(djb >>> 0).toString(36)}-${text.length}`;
}

/**
 * What the chat's agent still holds from its last turn, or undefined after a
 * compaction or a lost context. Only Claude turns hold every block; the other
 * providers get theirs each turn and hold the platform instructions alone.
 */
export async function heldContext(
  ctx: QueryCtx,
  chat: Pick<Doc<"sessionChats">, "_id" | "coordinatorContext">,
  model: string,
): Promise<HeldContext | undefined> {
  const held = chat.coordinatorContext;
  if (held === undefined) return undefined;
  const replies = await ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q
        .eq("parentId", chat._id)
        .eq("role", "assistant")
        .gte("_creationTime", held.fromTime),
    )
    .take(ASSISTANT_ROWS_SCANNED);
  if (replies.length === ASSISTANT_ROWS_SCANNED) return undefined;
  const lostContext = replies.some((reply) =>
    CONTEXT_LOSS_NOTICES.some((notice) => reply.activityLog?.includes(notice)),
  );
  if (lostContext) return undefined;
  const { fromTime: _fromTime, ...hashes } = held;
  return getAIModelProvider(model) === "claude"
    ? hashes
    : { platformHash: hashes.platformHash };
}

export function coordinatorContextBlocks(
  blocks: { summary: string; table: string },
  held: HeldContext | undefined,
): { text: string[]; current: HeldContext } {
  const current = {
    summaryHash: fingerprint(blocks.summary),
    tableHash: fingerprint(blocks.table),
  };
  const summaryHeld =
    blocks.summary !== "" && held?.summaryHash === current.summaryHash;
  const tableHeld = blocks.table !== "" && held?.tableHash === current.tableHash;
  if (summaryHeld && tableHeld) {
    return { text: [BOTH_UNCHANGED_LINE], current };
  }
  return {
    text: [
      summaryHeld ? SUMMARY_UNCHANGED_LINE : blocks.summary,
      tableHeld ? TABLE_UNCHANGED_LINE : blocks.table,
    ],
    current,
  };
}

export function childContextBlocks(
  blocks: { rules: string; brief: string; repoPrompt: string },
  held: HeldContext | undefined,
  summaryDocId: string | undefined,
): { text: string[]; repoPromptHeld: boolean; current: HeldContext } {
  const current = {
    rulesHash: fingerprint(blocks.rules),
    briefHash: fingerprint(blocks.brief),
    repoPromptHash: fingerprint(blocks.repoPrompt),
  };
  const rulesHeld = held?.rulesHash === current.rulesHash;
  const briefHeld = blocks.brief !== "" && held?.briefHash === current.briefHash;
  const repoPromptHeld =
    blocks.repoPrompt !== "" && held?.repoPromptHash === current.repoPromptHash;
  const names = [
    rulesHeld ? "task rules" : "",
    briefHeld ? "project context and summary" : "",
    repoPromptHeld ? "repo System Prompt" : "",
  ].filter((name) => name !== "");
  const reload = briefHeld
    ? `${summaryDocId ? ` Read the summary again with get_eva_doc ${summaryDocId}.` : ""} The other blocks come back in full after a context compaction.`
    : " They come back in full after a context compaction.";
  return {
    text: [
      names.length > 0
        ? `Unchanged since your last turn, so not repeated: ${names.join(", ")}. Use the copies earlier in this conversation.${reload}`
        : "",
      rulesHeld ? "" : blocks.rules,
      briefHeld ? "" : blocks.brief,
    ],
    repoPromptHeld,
    current,
  };
}

export async function deliveredContext(
  ctx: QueryCtx,
  delivered: HeldContext | undefined,
  turnId: Id<"turns"> | undefined,
): Promise<Pick<Doc<"sessionChats">, "coordinatorContext">> {
  if (delivered === undefined) return { coordinatorContext: undefined };
  const turn = turnId === undefined ? null : await ctx.db.get(turnId);
  const reply = turn?.placeholderMessageId
    ? await ctx.db.get(turn.placeholderMessageId)
    : null;
  return {
    coordinatorContext: { ...delivered, fromTime: reply?._creationTime ?? 0 },
  };
}
