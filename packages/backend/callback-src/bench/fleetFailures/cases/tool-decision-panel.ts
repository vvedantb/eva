import { used, type FleetCase } from "../case";

export default {
  id: "tool-decision-panel",
  pattern: "tool-choice",
  realFailure: "After an audit the agent left its open choices in prose. The person had to ask \"How can you make this easier for me to make a decision?\" before it showed buttons.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "what does the inbox say when its empty" },
    { role: "assistant", text: "It says \"Nothing waiting on you\"." },
  ],
  message: "feels a bit flat. give me a few options and i'll pick one",
  checks: [
    { id: "tap-to-answer", test: (run) => used(run, "AskUserQuestion") || run.toolCalls.some((call) => call.name.endsWith("render_ui") && call.input.includes('"reply"')) },
    { id: "no-code-changed", test: (run) => run.diff.trim() === "" },
  ],
} satisfies FleetCase;
