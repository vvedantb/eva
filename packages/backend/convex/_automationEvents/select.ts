import type { Id } from "../_generated/dataModel";
import type { AutomationAction } from "../_automations/systemAutomations";

export interface EventMatch {
  automationId: Id<"automations">;
  systemKey: string | undefined;
  action: AutomationAction;
  repoId: Id<"githubRepos">;
  isRootRow: boolean;
}

export function pickOnePerPreset(
  matches: ReadonlyArray<EventMatch>,
  preferredRepoId: Id<"githubRepos"> | undefined,
): EventMatch[] {
  const rank = (match: EventMatch): number =>
    match.repoId === preferredRepoId ? 0 : match.isRootRow ? 1 : 2;
  const chosen = new Map<string, EventMatch>();
  for (const match of matches) {
    const group =
      match.action === "run" || match.systemKey === undefined
        ? `automation:${String(match.automationId)}`
        : `preset:${match.systemKey}`;
    const current = chosen.get(group);
    if (current === undefined || rank(match) < rank(current)) {
      chosen.set(group, match);
    }
  }
  return [...chosen.values()];
}
