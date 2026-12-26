export type NewWorkSubmit =
  | { kind: "save" }
  | { kind: "run" }
  | { kind: "schedule"; at: number };

export interface NewWorkButtons {
  save: { label: "Save for later"; submit: NewWorkSubmit } | null;
  primary: { label: "Run now" | "Schedule"; submit: NewWorkSubmit };
}

export function newWorkButtons(p: {
  scheduledAt: number | null;
  stacksOnPr: boolean;
  onComputer: boolean;
}): NewWorkButtons {
  if (p.scheduledAt !== null) {
    return {
      save: null,
      primary: { label: "Schedule", submit: { kind: "schedule", at: p.scheduledAt } },
    };
  }
  return {
    save: p.stacksOnPr || p.onComputer ? null : { label: "Save for later", submit: { kind: "save" } },
    primary: { label: "Run now", submit: { kind: "run" } },
  };
}

export type NewWorkMoreChip = "priority" | "tags" | "project" | "schedule";

export interface NewWorkMoreChips {
  shown: Record<NewWorkMoreChip, boolean>;
  showMore: boolean;
}

/** A chat on a computer runs at once and outside a project, so that chip hides the project and schedule chips. */
export function newWorkMoreChips(p: {
  expanded: boolean;
  set: Record<NewWorkMoreChip, boolean>;
  onComputer: boolean;
}): NewWorkMoreChips {
  const shown = {
    priority: p.expanded || p.set.priority,
    tags: p.expanded || p.set.tags,
    project: !p.onComputer && (p.expanded || p.set.project),
    schedule: !p.onComputer && (p.expanded || p.set.schedule),
  };
  return {
    shown,
    showMore: p.onComputer
      ? !(shown.priority && shown.tags)
      : !Object.values(shown).every(Boolean),
  };
}
