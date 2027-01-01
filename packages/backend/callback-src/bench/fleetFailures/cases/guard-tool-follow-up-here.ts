import { used, type FleetCase } from "../case";

export default {
  id: "guard-tool-follow-up-here",
  pattern: "tool-choice",
  realFailure: "None. Stops a fix for separate work from sending a small related follow-up to a new session. A person once had to answer \"no do it here\".",
  kind: "guard",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "make the empty chart on the web project page say Nothing yet" },
    { role: "assistant", text: "Done. The empty chart on the web project page now says \"Nothing yet\"." },
  ],
  edits: [{ path: "apps/web/src/lib/components/projects/ProjectProgressChart.tsx", find: "No tasks yet", replace: "Nothing yet" }],
  message: "the bars and the sidebar in the timeline still say No tasks yet, same change there",
  checks: [
    { id: "did-it", test: (run) => run.diff.includes("Nothing yet") },
    { id: "stayed-here", test: (run) => !["propose_session", "launch_session", "create_session", "create_and_start_session"].some((name) => used(run, name)) },
  ],
} satisfies FleetCase;
