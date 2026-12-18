const WAKE_HEADER = "[project-update] Automatic turn. Since your last turn:";

/**
 * The whole reply of a wake turn that has nothing for the person. The turn
 * settles as usual; the chat never draws the reply (`isSilentReply`).
 */
export const SILENT_REPLY = "[no-reply]";

const WAKE_FOOTER = `Read the task table above, act on these, then update the project summary with update_project_summary if it changed. Do not message tasks that do not need it. If nothing here needs the person, reply with exactly ${SILENT_REPLY} and nothing else.`;

/** Footers of wake rows stored before `SILENT_REPLY`; still parsed. */
const OLD_WAKE_FOOTERS = [
  "Read the task table above, act on these, then update the project summary with update_project_summary if it changed. Do not message tasks that do not need it. If nothing here needs the person, reply in one line.",
];

/** The message one wake-up delivery puts in a project coordinator chat. */
export function coordinatorWakeMessage(lines: ReadonlyArray<string>): string {
  return [WAKE_HEADER, ...lines, WAKE_FOOTER].join("\n");
}

/** The update lines of a wake-up message, or null when `content` is not one. */
export function wakeMessageLines(content: string): string[] | null {
  const lines = content.split("\n");
  const footer = lines[lines.length - 1] ?? "";
  if (
    lines.length < 2 ||
    lines[0] !== WAKE_HEADER ||
    (footer !== WAKE_FOOTER && !OLD_WAKE_FOOTERS.includes(footer))
  ) {
    return null;
  }
  return lines.slice(1, -1);
}

/**
 * The reply a finished wake turn saves: `SILENT_REPLY` when the agent wrote
 * nothing or only the token, else undefined (the reply is saved as written).
 */
export function wakeTurnReply(result: string | null): string | undefined {
  const text = result?.trim() ?? "";
  return text === "" || text === SILENT_REPLY ? SILENT_REPLY : undefined;
}

/** A wake turn's silent reply: kept for the record, never drawn. */
export function isSilentReply(row: { role: string; content: string }): boolean {
  return row.role === "assistant" && row.content === SILENT_REPLY;
}
