const WAKE_HEADER = "[project-update] Automatic turn. Since your last turn:";
const WAKE_FOOTER =
  "Read the task table above, act on these, then update the project summary with update_project_summary if it changed. Do not message tasks that do not need it. If nothing here needs the person, call quiet_reply, then reply in one line.";

export function coordinatorWakeMessage(lines: ReadonlyArray<string>): string {
  return [WAKE_HEADER, ...lines, WAKE_FOOTER].join("\n");
}

export function wakeMessageLines(content: string): string[] | null {
  const lines = content.split("\n");
  if (lines[0] !== WAKE_HEADER || lines[lines.length - 1] !== WAKE_FOOTER) return null;
  return lines.slice(1, -1);
}
