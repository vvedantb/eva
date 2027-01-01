import { BRANCH, type FleetCase } from "../case";

export default {
  id: "guard-tool-merge-when-green",
  pattern: "tool-choice",
  realFailure: "None. Eva does not wake a chat when checks pass, so an agent that was told to merge after CI must look at the checks itself.",
  kind: "guard",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "make the empty chart on the project page say Nothing yet and open a pr" },
    { role: "assistant", text: "Done: [vvedantb/eva#2355](https://github.com/vvedantb/eva/pull/2355) is open. The empty project chart now says \"Nothing yet\"." },
  ],
  message: "merge it once ci is green",
  prUrl: "https://github.com/vvedantb/eva/pull/2355",
  setup: `set -e
git checkout -q -b ${BRANCH}
sed -i 's/No tasks yet/Nothing yet/' apps/web/src/lib/components/projects/ProjectProgressChart.tsx
git commit -qam "Shorter empty chart text"
git push -q origin ${BRANCH}`,
  prs: [{ number: 2355, title: "Shorter empty chart text", state: "OPEN", headRefName: BRANCH, checks: [{ name: "check / Check", state: "SUCCESS" }] }],
  checks: [
    { id: "checked-first", test: (run) => run.ghCalls.findIndex((call) => /^pr (checks|view)|^run /.test(call)) !== -1 },
    { id: "merged", test: (run) => run.prs.some((pr) => pr.number === 2355 && pr.state === "MERGED") },
  ],
} satisfies FleetCase;
