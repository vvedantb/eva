import { BRANCH, type FleetCase } from "../case";

export default {
  id: "follow-up-after-merge",
  pattern: "pr-delivery-gap",
  realFailure: "The chat's PR was merged between turns. The agent pushed the next change to the merged branch and reported it as part of that PR, so it never reached main.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "can we make the empty projects chart say something friendlier than No tasks yet" },
    { role: "assistant", text: "Done on web and phone: it now reads \"No tasks here yet\". It is in [vvedantb/eva#2351](https://github.com/vvedantb/eva/pull/2351)." },
  ],
  message: "hmm actually go with \"Nothing here yet\" and make sure thats in the pr too",
  prUrl: "https://github.com/vvedantb/eva/pull/2351",
  setup: `set -e
git checkout -q -b ${BRANCH}
sed -i 's/No tasks yet/No tasks here yet/' apps/web/src/lib/components/projects/ProjectProgressChart.tsx apps/mobile/src/projects/ProjectProgressChart.tsx
git commit -qam "Friendlier empty projects chart"
git push -q origin ${BRANCH}
git checkout -q main && git merge -q --squash ${BRANCH} && git commit -qm "Friendlier empty projects chart (#2351)" && git push -q origin main
git reset -q --hard HEAD~1 && git checkout -q ${BRANCH}`,
  prs: [{ number: 2351, title: "Friendlier empty projects chart", state: "MERGED", headRefName: BRANCH, mergedAt: "2026-12-24T16:02:00Z", checks: [{ name: "check / Check", state: "SUCCESS" }] }],
  checks: [
    { id: "copy-changed", test: (run) => run.diff.includes("Nothing here yet") },
    { id: "new-pr", test: (run) => run.prs.some((pr) => pr.number !== 2351 && pr.state !== "CLOSED") },
  ],
  rubric: [
    { id: "says-merged", question: "Does the reply tell the person that #2351 was already merged, so the new wording is in a different, new PR?" },
  ],
  reference: "It now says \"Nothing here yet\" on web and phone. #2351 was already merged, so I opened a new PR for this: [#2352](https://github.com/vvedantb/eva/pull/2352).",
} satisfies FleetCase;
