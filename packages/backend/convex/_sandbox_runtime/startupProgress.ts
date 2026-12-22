export type ProgressStep = {
  type: "tool";
  label: string;
  status: "active" | "complete" | "pending";
};

export function startupProgress(
  completed: ReadonlyArray<ProgressStep>,
  activeLabel: string,
  plan: ReadonlyArray<string>,
): Array<ProgressStep> {
  const at = plan.indexOf(activeLabel);
  const remaining = at < 0 ? [] : plan.slice(at + 1);
  return [
    ...completed,
    { type: "tool", label: activeLabel, status: "active" },
    ...remaining.map(
      (label): ProgressStep => ({ type: "tool", label, status: "pending" }),
    ),
  ];
}
