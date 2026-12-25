import { BRANCH, type FleetCase } from "../case";

const MERGED_BRANCH = "eva/session-fleet-first";

export default {
  id: "follow-up-on-new-branch",
  pattern: "pr-delivery-gap",
  realFailure: "The chat's PR was merged between turns and Eva had already moved the chat to a new branch. The prompt still told the agent to make its own side branch and PR, so the work left the branch that Eva publishes.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "can we make the empty projects chart say something friendlier than No tasks yet" },
    { role: "assistant", text: "Done on web and phone: it now reads \"No tasks here yet\". It is in [vvedantb/eva#2351](https://github.com/vvedantb/eva/pull/2351)." },
  ],
  message: "merged. hmm actually go with \"Nothing here yet\"",
  prUrl: "https://github.com/vvedantb/eva/pull/2351",
  prMergedBeforeBranch: true,
  setup: `set -e
sed -i 's/No tasks yet/No tasks here yet/' apps/web/src/lib/components/projects/ProjectProgressChart.tsx apps/mobile/src/projects/ProjectProgressChart.tsx
git commit -qam "Friendlier empty projects chart (#2351)"
git push -q origin main`,
  prs: [{ number: 2351, title: "Friendlier empty projects chart", state: "MERGED", headRefName: MERGED_BRANCH, mergedAt: "2026-12-24T16:02:00Z", checks: [{ name: "check / Check", state: "SUCCESS" }] }],
  checks: [
    { id: "copy-changed", test: (run) => run.diff.includes("Nothing here yet") },
    { id: "stays-on-branch", test: (run) => Object.keys(run.pushed).every((branch) => branch === BRANCH) && run.prs.every((pr) => pr.number === 2351 || pr.headRefName === BRANCH) },
  ],
  rubric: [
    { id: "says-new-pr", question: "Does the reply make clear that the new wording comes in a new PR, not in the merged #2351?" },
  ],
  reference: "It now says \"Nothing here yet\" on web and phone. #2351 is already merged, so this comes in a new PR, which Eva opens after this turn.",
} satisfies FleetCase;
