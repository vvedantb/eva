export type NewWorkSubmit =
  | { kind: "save" }
  | { kind: "run" }
  | { kind: "schedule"; at: number };

export interface NewWorkButtons {
  save: { label: "Save to board"; submit: NewWorkSubmit } | null;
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
    save: p.stacksOnPr ? null : { label: "Save to board", submit: { kind: "save" } },
    primary: { label: "Run now", submit: { kind: "run" } },
  };
}
