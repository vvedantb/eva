/**
 * The "+ New" composer, web and phone, in its two shapes: the Board's task
 * form and the Sessions rail's new-session page. Both show one chip row in
 * this order; a session shows only the chips it can store today (the rest
 * join it when every session gets a task record, plan B1).
 */
export const NEW_WORK_CHIPS = {
  task: ["app", "priority", "reviewer", "model", "branch", "labels", "project", "schedule"],
  session: ["app", "model", "branch"],
} as const;

export type NewWorkShape = keyof typeof NEW_WORK_CHIPS;

/**
 * The task form's buttons. With a schedule set, the one button saves and
 * schedules the run (Save and Run would start it now, so it hides).
 */
export function newTaskSubmitLabels(scheduledAt: number | null): {
  save: string;
  showRun: boolean;
} {
  return scheduledAt === null
    ? { save: "Save", showRun: true }
    : { save: "Save and schedule", showRun: false };
}
