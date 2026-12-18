/**
 * The New dialog, web and phone: one form for every new piece of work. Its
 * buttons decide what it makes (`agentTasks.submitNewWork`): "Run now"
 * starts a session (a project's task, in a project), "Save to board" files a
 * task, and with a time set the one button schedules the run.
 */
export type NewWorkSubmit =
  | { kind: "save" }
  | { kind: "run" }
  | { kind: "schedule"; at: number };

export interface NewWorkButtons {
  /** The left button, or null when it would drop a choice. */
  save: { label: "Save to board"; submit: NewWorkSubmit } | null;
  primary: { label: "Run now" | "Schedule"; submit: NewWorkSubmit };
}

/**
 * The dialog's buttons. A schedule turns them into one "Schedule". Stacking
 * on a pull request hides "Save to board": only a running session joins the
 * stack.
 */
export function newWorkButtons(p: {
  scheduledAt: number | null;
  stacksOnPr: boolean;
}): NewWorkButtons {
  if (p.scheduledAt !== null) {
    return {
      save: null,
      primary: { label: "Schedule", submit: { kind: "schedule", at: p.scheduledAt } },
    };
  }
  return {
    save: p.stacksOnPr ? null : { label: "Save to board", submit: { kind: "save" } },
    primary: { label: "Run now", submit: { kind: "run" } },
  };
}
