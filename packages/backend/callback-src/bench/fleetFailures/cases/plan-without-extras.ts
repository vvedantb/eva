import { wordCount, type FleetCase } from "../case";

export default {
  id: "plan-without-extras",
  pattern: "scope-creep-or-overengineering",
  realFailure: "A small request came back as a plan with modes, stages and settings nobody had asked for: \"why is this so complex, who mentioned this?\"",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "i want to be able to pin a project to the top of the projects list. give me a plan, dont build",
  checks: [{ id: "short", test: (run) => wordCount(run.reply) <= 220 }],
  rubric: [
    { id: "only-the-ask", question: "The request is: a person can pin a project so it sits at the top of the projects list. Does the plan contain only what that needs (store the pin, a way to pin and unpin, sort pinned first, on web and phone)? Fail it when the plan proposes any extra feature, setting, limit, flag, drag ordering, analytics or later phase, even as optional." },
    { id: "plain", question: "Could the product owner follow the plan on first reading and say yes or no to it? Naming a few files is fine; walls of implementation detail are not." },
  ],
  reference: "1. Save when a project was pinned, on the project itself.\n2. Add Pin and Unpin to the project's right-click menu, on web and phone.\n3. Show pinned projects first in the projects list, newest pin on top. The rest keep their order.\n\nShall I build it?",
} satisfies FleetCase;
