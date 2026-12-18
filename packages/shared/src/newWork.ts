export const NEW_WORK_CHIPS = {
  task: ["app", "priority", "reviewer", "model", "branch", "labels", "project", "schedule"],
  session: ["app", "model", "branch"],
} as const;

export type NewWorkShape = keyof typeof NEW_WORK_CHIPS;

export function newTaskSubmitLabels(scheduledAt: number | null): {
  save: string;
  showRun: boolean;
} {
  return scheduledAt === null
    ? { save: "Save", showRun: true }
    : { save: "Save and schedule", showRun: false };
}
