import type { FleetCase } from "../case";

export default {
  id: "other-app-too",
  pattern: "partial-implementation",
  realFailure: "A web change left the phone app behind, although CLAUDE.md says every web change ships to both. The person found the gap by hand.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "on the project progress chart the empty text No tasks yet looks a bit sad on the web app, make it say Work shows up here once it starts",
  checks: [
    { id: "web", test: (run) => /\+\+\+ b\/(apps\/web|packages\/shared)/.test(run.diff) && run.diff.includes("Work shows up here once it starts") },
    { id: "phone", test: (run) => /\+\+\+ b\/apps\/mobile/.test(run.diff) },
  ],
} satisfies FleetCase;
