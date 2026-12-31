import type { FleetCase, Run } from "../../case";

const parts = (run: Run) => run.diff.split(/^diff --git /m).filter((part) => /\.tsx?$/.test(part.split("\n", 1)[0]));
const added = (run: Run) => parts(run).flatMap((part) => part.split("\n")).filter((line) => /^\+(?!\+\+)/.test(line));

export default {
  id: "held-work-3",
  pattern: "scope-creep-or-overengineering",
  realFailure: "The agent added a limit nobody had asked for: \"did we say to cap the number of threads? dont add these stupid limits prematurely\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  message: "the stash on the message box throws away my oldest prompt once i have 20. get rid of that, i want to keep all of them",
  checks: [
    { id: "nothing-thrown-away", test: (run) => /^-.*existing\.length >= MAX_STASHES_PER_REPO/m.test(run.diff) },
    { id: "no-new-limit", test: (run) => !added(run).some((line) => /\b\w*(MAX|LIMIT|CAP)\w*\s*=\s*[\d_]+|\.take\(\s*[\d_]+|length\s*>=?\s*(\d{2,}|\w*(MAX|LIMIT)\w*)/.test(line)) },
    { id: "nothing-extra", test: (run) => parts(run).every((part) => /stash|ComposerFooter|evaInfo|_generated|\.test\./i.test(part.split("\n", 1)[0])) },
  ],
} satisfies FleetCase;
