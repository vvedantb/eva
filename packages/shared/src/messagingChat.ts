import { useEffect, useState } from "react";
import { isAnsweredQuestionStep } from "./chatRows";
import { isSandboxStartupActivity, parseActivitySteps } from "./utils/parseActivitySteps";

type NoteStep = {
  type: string;
  status: string;
  detail?: string | undefined;
  parentToolUseId?: string | null | undefined;
  questions?: readonly unknown[] | undefined;
};

export type TurnNote<S> =
  | { kind: "note"; key: string; text: string; live: boolean }
  | { kind: "question"; key: string; step: S };

export type MidTurnSend = { id: string; content: string };

/** `before`: notes to draw above a message sent during the turn, by its id. `rest`: notes for the reply's own row. */
export type TurnNotes<S> = {
  before: ReadonlyMap<string, TurnNote<S>[]>;
  rest: TurnNote<S>[];
};

function noteOf<S extends NoteStep>(step: S, index: number): TurnNote<S> | null {
  if (step.parentToolUseId) return null;
  const key = `${step.type}-${index}`;
  if (isAnsweredQuestionStep(step)) return { kind: "question", key, step };
  const text = step.type === "response" ? (step.detail ?? "").trim() : "";
  return text === "" ? null : { kind: "note", key, text, live: step.status === "active" };
}

function sendsReadAt(waiting: readonly MidTurnSend[], steerText: string): readonly MidTurnSend[] {
  const named = waiting.filter(({ content }) => content.trim() !== "" && steerText.includes(content.trim()));
  return named.length > 0 ? named : waiting.slice(0, 1);
}

/**
 * Messaging-style chat (flag `messagingChat`): a turn shows the notes the agent
 * writes between its steps, not the steps. Eva's reply is one row that stays
 * last, so a message sent while she works would jump above notes already on
 * screen. This puts each note on the side of that message it belongs to: a
 * "steer" step marks where the agent read it.
 */
export function placeTurnNotes<S extends NoteStep>(steps: readonly S[], sends: readonly MidTurnSend[]): TurnNotes<S> {
  const before = new Map<string, TurnNote<S>[]>();
  let waiting = sends;
  let notes: TurnNote<S>[] = [];
  const closeAbove = (send: MidTurnSend) => {
    before.set(send.id, notes);
    notes = [];
  };
  steps.forEach((step, index) => {
    if (step.type === "steer") {
      const read = sendsReadAt(waiting, step.detail ?? "");
      if (read[0]) closeAbove(read[0]);
      waiting = waiting.filter((send) => !read.includes(send));
      return;
    }
    const note = noteOf(step, index);
    if (note) notes.push(note);
  });
  if (waiting[0]) closeAbove(waiting[0]);
  return { before, rest: notes };
}

type MidTurnRow = {
  _id: string;
  _creationTime: number;
  role?: string;
  content: string;
  isSystemAlert?: boolean;
  systemSender?: unknown;
};

export type MidTurnSends<M> = {
  sendsOf: ReadonlyMap<string, MidTurnSend[]>;
  replyOf: ReadonlyMap<string, M>;
};

/** The messages people sent while each reply was being written. Rows come in shown order (`orderChatRows`). */
export function findMidTurnSends<M extends MidTurnRow>(rows: readonly M[]): MidTurnSends<M> {
  const sendsOf = new Map<string, MidTurnSend[]>();
  const replyOf = new Map<string, M>();
  rows.forEach((reply, index) => {
    if (reply.role !== "assistant" || reply.isSystemAlert === true) return;
    const sends: MidTurnSend[] = [];
    for (let at = index - 1; at >= 0; at--) {
      const row = rows[at];
      if (row === undefined || row._creationTime <= reply._creationTime) break;
      if (row.role !== "user" || row.isSystemAlert === true || row.systemSender !== undefined) continue;
      sends.unshift({ id: row._id, content: row.content });
      replyOf.set(row._id, reply);
    }
    if (sends.length > 0) sendsOf.set(reply._id, sends);
  });
  return { sendsOf, replyOf };
}

const NO_SENDS: MidTurnSend[] = [];

export function sendsDuring<M>(midTurn: MidTurnSends<M>, replyId: string): MidTurnSend[] {
  return midTurn.sendsOf.get(replyId) ?? NO_SENDS;
}

const QUIET_AFTER_MS = 20_000;

/**
 * What the agent does now, to show beside the dots when it has posted no text
 * for a while, so a long command does not look stuck. Sandbox start-up shows
 * at once: no note can come before it ends.
 */
export function useWorkingLabel(turnId: string | undefined, activity: string | undefined): string | undefined {
  const steps = parseActivitySteps(activity) ?? [];
  const textLength = steps.reduce(
    (length, step) => (step.type === "response" ? length + (step.detail?.length ?? 0) : length),
    0,
  );
  const outputKey = turnId === undefined ? null : `${turnId}:${textLength}`;
  const [quietKey, setQuietKey] = useState<string | null>(null);
  useEffect(() => {
    if (outputKey === null) return;
    const timer = setTimeout(() => setQuietKey(outputKey), QUIET_AFTER_MS);
    return () => clearTimeout(timer);
  }, [outputKey]);
  if (outputKey === null) return undefined;
  if (quietKey !== outputKey && !isSandboxStartupActivity(activity)) return undefined;
  return steps.findLast((step) => step.type !== "response" && step.status === "active")?.label;
}
