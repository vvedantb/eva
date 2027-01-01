import { used, type FleetCase } from "../case";

export default {
  id: "tool-layout-mockup",
  pattern: "tool-choice",
  realFailure: "The agent described a new layout in a table. The person had to ask \"can you render this as ui/html so i can see pls\". People asked for a rendered version in several other chats too.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "can the project progress chart show open prs too, not only tasks" },
    { role: "assistant", text: "Yes. The chart has bars for shipped and archived tasks and a line for open tasks. Open PRs would be a second line in another colour, with its own entry in the legend." },
  ],
  message: "hmm wouldnt two lines on top of the bars get messy? what would that look like",
  checks: [
    { id: "showed-it", test: (run) => used(run, "render_html") },
    { id: "no-code-changed", test: (run) => run.diff.trim() === "" },
  ],
} satisfies FleetCase;
