export const LEGACY_DRAFT_LABEL = "draft";

function appLabel(rootDirectory: string | undefined): string[] {
  const label = rootDirectory?.split("/").pop();
  return label ? [label] : [];
}

export function sessionPullRequestLabels(
  rootDirectory: string | undefined,
): string[] {
  return ["eva", "session", ...appLabel(rootDirectory)];
}

export function taskPullRequestLabels(params: {
  rootDirectory: string;
  isQuickTask: boolean;
}): string[] {
  return [
    "eva",
    params.isQuickTask ? "quick-task" : "project",
    ...appLabel(params.rootDirectory),
  ];
}

export function hasLegacyDraftLabel(labels: { name?: string }[]): boolean {
  return labels.some((label) => label.name === LEGACY_DRAFT_LABEL);
}
