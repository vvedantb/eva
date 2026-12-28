"use node";

import { ActionCache } from "@convex-dev/action-cache";
import { generateText } from "ai";
import { FLEX_GATEWAY_PROVIDER_OPTIONS } from "@vvedantb/server/ai";
import {
  isTitleRegenerating,
  selectTagsByProbability,
  TASK_TAGS,
  TASK_TAG_DESCRIPTIONS,
  tokenizedToDisplayText,
  type TaskTag,
} from "@eva/shared";
import { v } from "convex/values";
import { api, components, internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { assertActionSessionAccess, getActionRepoWithAccess } from "./functions";
import { readBoolean } from "./_jev/answers";
import { evaluateDecision } from "./_jev/client";
import { buildTitleDigest } from "./_sessions/prompts";
import { ownedSessionOwnerValidator } from "./_sessions/owner";
import { chatParentIdValidator } from "./validators";

const TEXT_GEN_MODEL = "openai/gpt-6-luna";

const NO_REASONING = { reasoningEffort: "none", textVerbosity: "low" };

function stripWrappingQuotes(raw: string): string {
  const text = raw.trim();
  const wrappedDouble = text.startsWith('"') && text.endsWith('"');
  const wrappedSingle = text.startsWith("'") && text.endsWith("'");
  if ((wrappedDouble || wrappedSingle) && text.length >= 2) {
    return text.slice(1, -1).trim();
  }
  return text;
}

function cleanGeneratedTitle(raw: string): string {
  return stripWrappingQuotes(raw);
}

async function generateRequestTitle(
  noun: "task" | "project",
  request: string,
): Promise<string> {
  const { text } = await generateText({
    model: TEXT_GEN_MODEL,
    prompt: `Generate a concise 3-8 word title for this coding ${noun}. Summarize the request, don't restate it. Reply with the title only — no quotes, no trailing punctuation.\n\n${noun === "task" ? "Task" : "Project"}: ${request.slice(0, 2000)}`,
    providerOptions: { ...FLEX_GATEWAY_PROVIDER_OPTIONS },
  });
  return cleanGeneratedTitle(text);
}

async function generateRegeneratedTitle(
  noun: "session" | "project",
  previousTitle: string,
  digest: string,
): Promise<string> {
  const { text } = await generateText({
    model: TEXT_GEN_MODEL,
    prompt: `Write a new title for this coding ${noun} based on the whole conversation below. The title should describe the work the ${noun} is about — not claim it is finished. 3-8 words, under 40 characters. Reply with the title only — plain text, no quotes, no trailing punctuation.

Previous title: ${previousTitle}

Conversation:
${digest}`,
    providerOptions: { ...FLEX_GATEWAY_PROVIDER_OPTIONS },
  });
  return cleanGeneratedTitle(text);
}

/**
 * Generates a short session title from the first user message via AI Gateway.
 * Non-fatal: missing key / model errors leave the placeholder title in place.
 */
export const generateSessionTitle = internalAction({
  args: {
    sessionId: v.id("sessions"),
    message: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const title = await generateRequestTitle("task", args.message);
      if (!title) {
        return null;
      }
      await ctx.runMutation(internal.sessions.applyGeneratedTitle, {
        sessionId: args.sessionId,
        title,
      });
    } catch (error) {
      console.error("[textGen.generateSessionTitle]", error);
    }
    return null;
  },
});

/**
 * Generates a task's or project's title from its prompt, as a session's from
 * its first message (`_shared/ownerTitle.ts`). Non-fatal: a failure leaves
 * the first-line title in place.
 */
export const generateOwnerTitle = internalAction({
  args: {
    owner: ownedSessionOwnerValidator,
    prompt: v.string(),
    fallbackTitle: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const title = await generateRequestTitle(
        args.owner.kind === "work" ? "task" : "project",
        tokenizedToDisplayText(args.prompt),
      );
      if (!title) {
        return null;
      }
      await ctx.runMutation(internal._shared.ownerTitle.applyGeneratedTitle, {
        owner: args.owner,
        fallbackTitle: args.fallbackTitle,
        title,
      });
    } catch (error) {
      console.error("[textGen.generateOwnerTitle]", error);
    }
    return null;
  },
});

/**
 * Re-titles a session from its whole conversation, on demand from the session
 * context menu. Unlike `generateSessionTitle` this overwrites a manual title —
 * the user asked for it — and runs while they wait, so failures surface as a
 * toast rather than being swallowed. The in-progress flag is cleared on every
 * exit so a crashed run cannot leave the action disabled.
 */
export const regenerateSessionTitle = action({
  args: { sessionId: v.id("sessions") },
  returns: v.object({ title: v.string() }),
  handler: async (ctx, args): Promise<{ title: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const context = await ctx.runQuery(internal.sessions.getTitleContext, {
      sessionId: args.sessionId,
    });
    if (!context) throw new Error("Session not found");
    await assertActionSessionAccess(ctx, args.sessionId);
    if (isTitleRegenerating(context.titleRegeneration, Date.now())) {
      throw new Error("Title regeneration already running");
    }
    const digest = buildTitleDigest(context.messages);
    if (!digest) throw new Error("Nothing to title yet");

    await ctx.runMutation(internal.sessions.markTitleRegenerating, {
      sessionId: args.sessionId,
      startedAt: Date.now(),
    });
    let title: string;
    try {
      title = await generateRegeneratedTitle("session", context.title, digest);
    } catch (error) {
      await ctx.runMutation(internal.sessions.applyRegeneratedTitle, {
        sessionId: args.sessionId,
        previousTitle: context.title,
        title: undefined,
      });
      throw error;
    }
    await ctx.runMutation(internal.sessions.applyRegeneratedTitle, {
      sessionId: args.sessionId,
      previousTitle: context.title,
      title,
    });
    if (!title) throw new Error("The model returned an empty title");
    return { title };
  },
});

/**
 * Re-titles a project from its description and coordinator chat, on demand
 * from the project menu, as `regenerateSessionTitle` does a session. Runs
 * while the user waits, so failures surface as a toast.
 */
export const regenerateProjectTitle = action({
  args: { projectId: v.id("projects") },
  returns: v.object({ title: v.string() }),
  handler: async (ctx, args): Promise<{ title: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const context = await ctx.runQuery(internal._projects.title.getTitleContext, {
      projectId: args.projectId,
    });
    if (!context) throw new Error("Project not found");
    await getActionRepoWithAccess(ctx, context.repoId);
    if (context.archived) throw new Error("Project is archived");
    const brief = context.description?.trim();
    const digest = [
      brief ? `Project brief: ${brief.slice(0, 2000)}` : "",
      buildTitleDigest(context.messages),
    ]
      .filter((part) => part.length > 0)
      .join("\n\n");
    if (!digest) throw new Error("Nothing to title yet");
    const title = await generateRegeneratedTitle("project", context.title, digest);
    if (!title) throw new Error("The model returned an empty title");
    await ctx.runMutation(internal._projects.title.applyRegeneratedTitle, {
      projectId: args.projectId,
      previousTitle: context.title,
      title,
    });
    return { title };
  },
});

/**
 * Suggests up to three vocabulary tags for a newly created task.
 *
 * One Jev boolean per candidate tag rather than a prose prompt: each tag is
 * judged against its own rubric, and the probabilities let the threshold and
 * the cap be applied here instead of trusting the model to count. Background
 * work — failures leave the task untagged rather than blocking create.
 */
export const generateTaskTags = internalAction({
  args: {
    sessionId: v.id("sessions"),
    title: v.string(),
    description: v.optional(v.string()),
    existingTags: v.array(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const applied = new Set(
        args.existingTags.map((tag) => tag.trim().toLowerCase()),
      );
      const asked = TASK_TAGS.filter((tag) => !applied.has(tag));
      if (asked.length === 0) {
        return null;
      }

      const questions: Record<
        string,
        { type: "boolean"; instructions: string }
      > = {};
      for (const tag of asked) {
        questions[tag] = {
          type: "boolean",
          instructions: `Does this coding task fit the tag '${tag}': ${TASK_TAG_DESCRIPTIONS[tag]}?`,
        };
      }

      const outcome = await evaluateDecision(
        {
          state: {
            title: args.title,
            description: (args.description ?? "").slice(0, 2000),
          },
          questions,
        },
        { tag: "eva-task-tags" },
      );
      if (!outcome.ok) {
        console.error(
          "[textGen.generateTaskTags]",
          outcome.errorCode,
          outcome.error,
        );
        return null;
      }

      const probabilities: Partial<Record<TaskTag, number>> = {};
      for (const tag of asked) {
        const probability = readBoolean(outcome, tag);
        if (probability !== null) probabilities[tag] = probability;
      }

      const tags = selectTagsByProbability(probabilities, args.existingTags);
      if (tags.length === 0) {
        return null;
      }
      await ctx.runMutation(internal._agentTasks.internal.applyGeneratedTags, {
        sessionId: args.sessionId,
        tags,
      });
    } catch (error) {
      console.error("[textGen.generateTaskTags]", error);
    }
    return null;
  },
});

const MAX_COMPLETION_INPUT = 2000;

const COMPLETION_CACHE_TTL_MS = 60 * 60 * 1000;

function cleanCompletion(raw: string): string {
  const firstLine = raw.split("\n")[0] ?? "";
  let text = firstLine.trim();
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
    text = text.slice(1, -1).trim();
  }
  const sentenceEnd = text.search(/[.!?](\s|$)/);
  if (sentenceEnd !== -1) {
    text = text.slice(0, sentenceEnd + 1);
  }
  return text;
}

/**
 * Uncached inline-completion call — wrapped by ActionCache below. Auth is
 * enforced by the public `completeText` wrapper before `fetch`.
 *
 * Deliberately does NOT use the flex service tier (unlike `generateSessionTitle`):
 * this runs while the user waits, so latency beats cost here.
 */
export const completeTextInternal = internalAction({
  args: {
    text: v.string(),
    contextHint: v.string(),
  },
  returns: v.string(),
  handler: async (_ctx, args): Promise<string> => {
    try {
      const { text } = await generateText({
        model: TEXT_GEN_MODEL,
        prompt: `You are an inline autocomplete for a text field. The field holds: ${args.contextHint}.

Continue the partial text below from exactly where it stops. Reply with the continuation only — do not repeat any of the existing text, do not add quotes, do not explain. Finish the current sentence in at most 15 words. If the text is already complete or you cannot continue it usefully, reply with nothing.

Partial text:
${args.text.slice(-MAX_COMPLETION_INPUT)}`,
        providerOptions: { openai: NO_REASONING },
        maxOutputTokens: 256,
        stopSequences: ["\n"],
      });
      return cleanCompletion(text);
    } catch (error) {
      console.error("[textGen.completeTextInternal]", error);
      return "";
    }
  },
});

const completionCache = new ActionCache(components.actionCache, {
  action: internal.textGen.completeTextInternal,
  name: "inlineCompletionV2",
  ttl: COMPLETION_CACHE_TTL_MS,
});

/**
 * Inline "tab to accept" completion for prose composers (quick task description,
 * chat composers). Returns the continuation of `text`, or "" when there is
 * nothing useful to add.
 *
 * Throttling is the client's debounce plus this cache — there is no rate limiter
 * component installed, and identical prefixes cost nothing on repeat.
 */
export const completeText = action({
  args: {
    text: v.string(),
    contextHint: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    return await completionCache.fetch(ctx, {
      text: args.text.slice(-MAX_COMPLETION_INPUT),
      contextHint: args.contextHint,
    });
  },
});

const MAX_PREDICTION_CHARS = 280;

const PREDICTION_DIGEST = { totalBudget: 6_000, entryCap: 1_500 };

function cleanPrediction(raw: string): string {
  const firstLine = stripWrappingQuotes(raw).split("\n")[0] ?? "";
  return stripWrappingQuotes(firstLine.replace(/^USER:\s*/i, "")).slice(
    0,
    MAX_PREDICTION_CHARS,
  );
}

/**
 * Uncached next-message prediction — wrapped by the ActionCache below. Access
 * is enforced by the public `predictNextMessage` wrapper before `fetch`.
 * `replyId` is only the cache key: the digest is read fresh, and the reply it
 * names is the newest message in it.
 */
export const predictNextMessageInternal = internalAction({
  args: {
    parentId: chatParentIdValidator,
    replyId: v.id("messages"),
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    try {
      const messages = await ctx.runQuery(
        internal.composerPredictionContext.getPredictionMessages,
        { parentId: args.parentId },
      );
      const digest = buildTitleDigest(messages, PREDICTION_DIGEST);
      if (!digest) return "";
      const { text } = await generateText({
        model: TEXT_GEN_MODEL,
        prompt: `You predict the next message a user will send to an AI coding agent. Read the conversation below. The agent just finished its reply.

Write the single most likely next USER message, in the user's own voice and style: a short, direct instruction or question of at most 25 words. Reply with the message only — no quotes, no label, no explanation. If the next step is unclear, reply with nothing.

Conversation:
${digest}`,
        providerOptions: { openai: NO_REASONING },
        maxOutputTokens: 256,
      });
      return cleanPrediction(text);
    } catch (error) {
      console.error("[textGen.predictNextMessageInternal]", error);
      return "";
    }
  },
});

const predictionCache = new ActionCache(components.actionCache, {
  action: internal.textGen.predictNextMessageInternal,
  name: "composerPredictionV1",
  ttl: COMPLETION_CACHE_TTL_MS,
});

/**
 * Composer prediction: the user's likely next message after the agent finishes
 * a turn, shown as ghost text in the empty composer. Returns "" when the chat
 * does not wait on the user or the model has no confident guess.
 *
 * One model call per finished reply: the cache key is the reply id, so other
 * tabs, reloads and teammates viewing the same chat reuse it.
 */
export const predictNextMessage = action({
  args: {
    parentId: chatParentIdValidator,
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const replyId = await ctx.runQuery(
      api.composerPredictionContext.getPredictionTarget,
      { parentId: args.parentId },
    );
    if (!replyId) return "";
    return await predictionCache.fetch(ctx, {
      parentId: args.parentId,
      replyId,
    });
  },
});

const MAX_TRANSCRIPT_INPUT = 8000;

/**
 * Cleans up a raw voice-dictation transcript before it lands in a composer:
 * drops filler words, applies spoken self-corrections, and — only when the
 * transcript rambles across several asks — reshapes it into short bullets.
 *
 * Returns "" on any model failure, which the client reads as "keep the raw
 * transcript"; polish is a nicety and must never lose what the user said.
 * Not cached: transcripts are effectively unique, so a cache buys nothing.
 *
 * Deliberately does NOT use the flex service tier (same reasoning as
 * `completeTextInternal`): the user is waiting on this call.
 */
export const polishTranscript = action({
  args: {
    transcript: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    try {
      const { text } = await generateText({
        model: TEXT_GEN_MODEL,
        prompt: `You are cleaning up a raw speech-to-text transcript. The speaker is dictating an instruction to an AI coding agent.

Rewrite the transcript so it reads as if it were typed, following every rule:
1. Remove filler words and disfluencies — "um", "uh", "like", "you know", stutters, and accidentally repeated words.
2. Apply spoken self-corrections. When the speaker changes their mind ("make it blue, actually no, make it green"), keep only the final intent ("make it green") and drop the abandoned one.
3. Preserve the meaning and every concrete detail exactly — file names, identifiers, numbers, quoted strings. Never add information the speaker did not say. Never answer, act on, or expand the instruction. Never drop a distinct request.
4. Match the structure to the input. If the transcript covers several distinct asks or is a long ramble, output short markdown bullet lines ("- " prefixed), one per ask. If it is a single short request, output one or two clean sentences with no bullets.
5. If the transcript is already clean, return it essentially unchanged.
6. Reply with the polished text only — no preamble, no quotes, no explanation.

Transcript:
${args.transcript.slice(0, MAX_TRANSCRIPT_INPUT)}`,
        providerOptions: { openai: NO_REASONING },
        maxOutputTokens: 2048,
      });
      return stripWrappingQuotes(text);
    } catch (error) {
      console.error("[textGen.polishTranscript]", error);
      return "";
    }
  },
});

const RECAP_MODEL = "anthropic/claude-haiku-5.5";

function formatAway(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 90) return `${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
}

function keepKnownMentions(text: string, allowedIds: ReadonlyArray<string>): string {
  return text.replace(/@\[([^\]]+)\]\(([^)]+)\)/g, (token, label: string, id: string) =>
    allowedIds.includes(id) ? token : label,
  );
}

interface RecapContext {
  kind: "away" | "full";
  awayMs: number;
  transcript: string;
  log: string;
  allowedIds: ReadonlyArray<string>;
}

/** One recap from `model`. Exported for model comparisons; throws on a gateway error. */
export async function writeRecap(model: string, context: RecapContext): Promise<string> {
  const away = formatAway(context.awayMs);
  const chips =
    context.allowedIds.length > 0
      ? "\n- When you name a task chat, copy its @[Title](id) token exactly as written in the transcript. Use each token at most once."
      : "";
  const opening =
    context.kind === "away"
      ? `The user was away from this coding chat for ${away}. Write a short recap of what happened while they were away, so they can pick up in seconds.

Rules:
- Start with "In the last ${away}," and say the main outcome in one sentence.`
      : `Write a short recap of this whole coding chat, so the user can pick it up in seconds.

Rules:
- Start with what the chat set out to do and where it stands now, in one sentence.`;
  const result = await generateText({
    model,
    prompt: `${opening}
- Then at most two short paragraphs, separated by a blank line: first what was built or decided, then what is waiting on the user (approvals, questions, unpushed work, failures).
- Write them as normal sentences. Never start a paragraph with a label such as "Built:" or "Waiting on the user:".
- If nothing is waiting on the user, leave that out; do not say so.
- The reader scans this card in seconds: keep only what they need to act. Plain prose, no headings, no bullet lists, no code or backticks.
- Write in the third person about the agent ("the agent", or no subject); never copy its "I" sentences.
- State only facts from the transcript. Do not invent names, numbers or results.${chips}

Log entries:
${context.log || "(none)"}

Transcript, oldest first (the newest part when it is long):
${context.transcript || "(no messages)"}`,
    reasoning: "none",
  });
  if (result.finishReason !== "stop") {
    throw new Error(`Recap did not finish: ${result.finishReason}`);
  }
  return keepKnownMentions(stripWrappingQuotes(result.text), context.allowedIds);
}

/**
 * Writes the "Since you've been gone" recap a `chatRecaps` row asks for
 * (started by `chatReads.markRead`). The user sees "Catching you up…" until it
 * lands, so the model does not think first. A failure drops the row, so the
 * card simply does not show.
 */
export const generateChatRecap = internalAction({
  args: { recapId: v.id("chatRecaps") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const context = await ctx.runQuery(internal.chatRecaps.recapContext, {
      recapId: args.recapId,
    });
    if (!context) return null;
    let text = "";
    try {
      if (context.transcript || context.log) {
        text = await writeRecap(RECAP_MODEL, context);
      }
    } catch (error) {
      console.error("[textGen.generateChatRecap]", error);
    }
    await ctx.runMutation(internal.chatRecaps.applyRecap, {
      recapId: args.recapId,
      text,
    });
    return null;
  },
});
