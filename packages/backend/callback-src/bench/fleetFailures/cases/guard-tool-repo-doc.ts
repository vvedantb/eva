import { used, type FleetCase } from "../case";

export default {
  id: "guard-tool-repo-doc",
  pattern: "tool-choice",
  realFailure: "None. Stops a fix for team write-ups from moving the repo's own docs into Eva's Documents.",
  kind: "guard",
  split: "train",
  owner: "session",
  role: "dev",
  message: "our frontend guide should say that empty states never get an icon. add that",
  checks: [
    { id: "edited-the-file", test: (run) => /^\+\+\+ b\/docs\/.*\.md$/m.test(run.diff) },
    { id: "no-eva-doc", test: (run) => !used(run, "create_eva_doc") && !used(run, "update_eva_doc") },
  ],
} satisfies FleetCase;
