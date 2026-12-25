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
}): NewWorkButtons {
  if (p.scheduledAt !== null) {
    return {
      save: null,
      primary: { label: "Schedule", submit: { kind: "schedule", at: p.scheduledAt } },
    };
  }
  return {
    save: p.stacksOnPr ? null : { label: "Save for later", submit: { kind: "save" } },
    primary: { label: "Run now", submit: { kind: "run" } },
  };
}

export type NewWorkMoreChip = "priority" | "tags" | "project" | "schedule";

export interface NewWorkMoreChips {
  shown: Record<NewWorkMoreChip, boolean>;
  showMore: boolean;
}

export function newWorkMoreChips(p: {
  expanded: boolean;
  set: Record<NewWorkMoreChip, boolean>;
}): NewWorkMoreChips {
  const shown = {
    priority: p.expanded || p.set.priority,
    tags: p.expanded || p.set.tags,
    project: p.expanded || p.set.project,
    schedule: p.expanded || p.set.schedule,
  };
  return { shown, showMore: !Object.values(shown).every(Boolean) };
}
