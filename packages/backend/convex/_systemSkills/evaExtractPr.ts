import type { SystemSkillHydration } from "./registry";

export function buildEvaExtractPrContent({
  baseBranch,
}: SystemSkillHydration): string {
  return `# eva-extract-pr

Ship this chat's work as a separate PR that merges on its own.

Never push this branch's commits to another ref: identical SHAs make GitHub auto-merge this chat's PR too. Squash onto a fresh side branch instead. Name it after this chat's branch, so Eva links the new PR to this chat.

\`\`\`bash
git add -A -- ':!*.png' ':!recordings/' ':!screenshots/' ':!plan.md' && git commit -m "<summary>" || echo "nothing to commit"
CHAT_BRANCH=$(git branch --show-current)
SIDE="$CHAT_BRANCH-<short-slug>"
git fetch origin
git checkout --no-track -b "$SIDE" origin/${baseBranch}
git merge --squash "$CHAT_BRANCH"
git commit -m "<summary>"
git push -u origin "refs/heads/$SIDE:refs/heads/$SIDE"
gh pr create --fill --base ${baseBranch}
git checkout "$CHAT_BRANCH"
\`\`\`

- Always push by an explicit refspec as above. Never run \`git push origin HEAD\` or a bare \`git push\`.
- Resolve squash conflicts if there are any.
- After that PR merges, merge origin/${baseBranch} into the chat branch before you continue.
`;
}
