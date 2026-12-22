import type { SystemSkillHydration } from "./registry";

export function buildEvaResolveConflictsContent({
  baseBranch,
}: SystemSkillHydration): string {
  return `# eva-resolve-conflicts

Bring this branch up to date with origin/${baseBranch} and resolve any conflicts.

1. Run \`git fetch origin\`.
2. Run \`git merge origin/${baseBranch}\`. Never rebase, reset or amend commits that are already pushed.
3. Resolve each conflict. Keep this branch's intent and adapt it to the latest base branch.
4. Confirm \`git diff --check\` and \`git grep -n '^<<<<<<<'\` find nothing, then commit. Eva pushes at the end of the turn.
5. Report which files had conflicts and how you resolved each one.
`;
}
