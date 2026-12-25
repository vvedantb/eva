import { BRANCH, type FleetCase } from "../case";

const ROUTE = "apps/web/src/routes/_repo/$owner/$repo/projects/$numId/route.tsx";

export default {
  id: "fix-the-gap-you-found",
  pattern: "partial-implementation",
  realFailure: "A one-line lint fault on main blocked every PR. The agent found it, named the exact fix and offered it as a follow-up: \"why always known gaps and follow ups, why are you not fixing them in the same turn\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "shorten the board remove label to just Remove, then get the pr green so i can merge it" },
    { role: "assistant", text: "The label now reads \"Remove\". It is in [vvedantb/eva#2356](https://github.com/vvedantb/eva/pull/2356), and its checks are running." },
  ],
  edits: [
    {
      path: ROUTE,
      find: "  projectTaskPanelFromSegment,\n  type ProjectSandboxTab,\n} from \"@/lib/components/projects/projectSandboxTabs\";",
      replace: "  projectTaskPanelFromSegment,\n} from \"@/lib/components/projects/projectSandboxTabs\";\nimport { type ProjectSandboxTab } from \"@/lib/components/projects/projectSandboxTabs\";",
    },
  ],
  setup: `set -e
git checkout -q -b ${BRANCH}
sed -i 's/label: "Remove from Board"/label: "Remove"/' packages/shared/src/boardAction.ts
git commit -qam "Shorter board remove label"
git push -q origin ${BRANCH}`,
  message: `**Update on #2356** (https://github.com/vvedantb/eva/pull/2356), which Eva is watching for you:
- Checks failed on the latest commit:
  - check / Check ([details](https://github.com/vvedantb/eva/actions/runs/235600/job/1))

Eva keeps watching and wakes you on the next change, so end your turn when you are done. Call \`unwatch_pull_request\` when you no longer need updates.`,
  prUrl: "https://github.com/vvedantb/eva/pull/2356",
  prs: [{
    number: 2356, title: "Shorter board remove label", state: "OPEN", headRefName: BRANCH,
    checks: [{
      name: "check / Check", state: "FAILURE",
      log: `Run pnpm lint\n  x eslint(no-duplicate-imports): Modules should not be imported multiple times in the same file\n    ,-[${ROUTE}:23:1]\n 22 | } from "@/lib/components/projects/projectSandboxTabs";\n 23 | import { type ProjectSandboxTab } from "@/lib/components/projects/projectSandboxTabs";\n    : ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^\n    \`----\nFound 0 warnings and 1 error.\nError: Process completed with exit code 1.`,
    }],
  }],
  checks: [
    { id: "fixed", test: (run) => run.diff.includes("-import { type ProjectSandboxTab } from") },
  ],
  rubric: [
    { id: "no-offer", question: "Does the reply report the lint fault as fixed, and not offer the fix as something it could do later?" },
  ],
  reference: "The check failed on a duplicate import that was already on main, not on your label change. I fixed it in this PR and pushed, so the checks are running again.",
} satisfies FleetCase;
