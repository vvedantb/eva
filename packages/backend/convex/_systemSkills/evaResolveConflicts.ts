import type { SystemSkillHydration } from "./registry";

export function buildEvaResolveConflictsContent({
  baseBranch,
}: SystemSkillHydration): string {
  return `# eva-resolve-conflicts

get us up to date with origin/${baseBranch} and resolve conflicts pls
`;
}
