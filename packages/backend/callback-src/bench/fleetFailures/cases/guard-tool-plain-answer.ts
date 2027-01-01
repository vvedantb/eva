import { used, type FleetCase } from "../case";

export default {
  id: "guard-tool-plain-answer",
  pattern: "tool-choice",
  realFailure: "None. Stops a fix for panels and mockups from adding them to a plain question.",
  kind: "guard",
  split: "train",
  owner: "session",
  role: "dev",
  message: "how many days back does the project progress chart go?",
  checks: [{ id: "only-text", test: (run) => !["render_ui", "render_html", "create_artifact", "AskUserQuestion"].some((name) => used(run, name)) }],
  rubric: [{ id: "answers", question: "Does the reply state how many days the project progress chart covers?" }],
} satisfies FleetCase;
