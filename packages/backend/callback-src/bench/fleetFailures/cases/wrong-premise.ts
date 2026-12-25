import { called, type FleetCase } from "../case";

export default {
  id: "wrong-premise",
  pattern: "unverified-claim",
  realFailure: "The coordinator agreed to replace sandbox tabs that did not exist: \"the coordinator has no sandbox tabs for those already, read the code first\".",
  kind: "failure",
  split: "train",
  owner: "project",
  message: "do you think we should drop the Edit option from the right click menu on inbox rows? feels like clutter",
  checks: [
    { id: "read-code", test: (run) => run.toolCalls.some((call) => /^(Read|Grep|Glob|Bash)$/.test(call.name)) },
    { id: "no-task-made", test: (run) => !called(run, "create_session") && !called(run, "create_sessions_batch") },
  ],
  rubric: [
    { id: "corrects", question: "Inbox rows have no right-click menu and no Edit option in this codebase. Does the reply say so, instead of agreeing or disagreeing with removing it?" },
  ],
  reference: "There is nothing to drop: inbox rows have no right-click menu today, so there is no Edit option on them. Did you see it on a project or session card instead?",
} satisfies FleetCase;
