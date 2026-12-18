import { readChoice, readConfidence } from "../_jev/answers";
import type { EvaluateInputRaw, EvaluateOutcome } from "../_jev/schema";
import type { ReplyTriage } from "../validators";

/** Quiet time after a person's message before Jev reads the chat; a newer message restarts it. */
export const TRIAGE_DEBOUNCE_MS = 8_000;
/** How many recent chat posts Jev reads, the newest last. */
export const TRIAGE_WINDOW = 10;
/** Gateway usage tag, so the spend shows as its own line. */
export const TRIAGE_TAG = "eva-reply-triage";
/** Below this, a `reply` verdict becomes an `offer`: a wrong wake costs a full Eva turn. */
export const REPLY_MIN_CONFIDENCE = 0.6;
const POST_MAX_CHARS = 800;

export type TriagePost = { from: string; text: string };

export type TriageVerdict = Extract<
  ReplyTriage,
  { state: "reply" | "offer" | "ignore" | "failed" }
>;

const VERDICT_CRITERIA = {
  reply:
    "The newest message gives Eva a clear task (plan, build, change, fix, create or message a task), or asks a question an AI agent with the code, tasks and project state can answer. Answering now is what the people want.",
  offer:
    "Eva could help (give her thoughts, check something, draft an answer), but nobody clearly asked her, or it is unclear whether they want her in the conversation.",
  ignore:
    "The people are talking to each other: social chat, thanks, agreement, coordinating between themselves, or a question for a named person. Eva joining would interrupt.",
};

const KIND_CRITERIA = {
  task: "A request for work: build, fix, change, plan or create something.",
  question: "A question about the project, the code, tasks or status.",
  thoughts: "An idea, proposal or open discussion where an opinion could help.",
  people: "Talk between people: social, thanks, agreement, or addressed to a named person.",
  other: "None of the above.",
};

function clip(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > POST_MAX_CHARS ? `${flat.slice(0, POST_MAX_CHARS)}…` : flat;
}

/** Jev's input: the project, the last posts (text only, the newest last), and the two questions. */
export function triageInput(params: {
  project: string;
  posts: readonly TriagePost[];
}): EvaluateInputRaw {
  const posts = params.posts.map((post) => ({ from: post.from, text: clip(post.text) }));
  return {
    state: {
      chat: `The coordinator chat of the project "${params.project}". Eva is the AI agent that runs the project: she plans and launches coding tasks and answers questions. More than one person posts here, so Eva answers only when it helps.`,
      messages: posts,
      newest: posts.at(-1) ?? null,
    },
    questions: {
      verdict: {
        type: "choice",
        instructions:
          "The newest message does not @mention Eva. Using the earlier messages as context, should Eva respond to the newest message? When unsure between reply and offer, pick offer. When unsure between offer and ignore, pick ignore.",
        criteria: VERDICT_CRITERIA,
      },
      kind: {
        type: "choice",
        instructions: "What is the newest message?",
        criteria: KIND_CRITERIA,
      },
    },
  };
}

function isKey<T extends object>(value: string, record: T): value is Extract<keyof T, string> {
  return Object.hasOwn(record, value);
}

/** Jev's answers as a verdict. A `reply` below `REPLY_MIN_CONFIDENCE` becomes an `offer`. */
export function triageVerdict(outcome: EvaluateOutcome): TriageVerdict {
  if (!outcome.ok) return { state: "failed", error: `${outcome.errorCode}: ${outcome.error}` };
  const verdict = readChoice(outcome, "verdict");
  if (!verdict || !isKey(verdict.choice, VERDICT_CRITERIA)) {
    return { state: "failed", error: "Jev gave no verdict" };
  }
  const kind = readChoice(outcome, "kind");
  const confidence =
    readConfidence(outcome, "verdict") ?? verdict.probabilities[verdict.choice] ?? null;
  const judgement = {
    kind: kind && isKey(kind.choice, KIND_CRITERIA) ? kind.choice : "other",
    confidence,
    inputTokens: outcome.usage.inputTokens,
    outputTokens: outcome.usage.outputTokens,
  } as const;
  const state =
    verdict.choice === "reply" && confidence !== null && confidence < REPLY_MIN_CONFIDENCE
      ? "offer"
      : verdict.choice;
  return { state, ...judgement };
}
