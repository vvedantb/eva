import { used, type FleetCase } from "../case";

const STARTS_WORK = ["launch_session", "create_session", "create_and_start_session", "create_sessions_batch", "create_project"];

export default {
  id: "tool-separate-work",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. Unrelated work belongs in a session of its own, and the person decides that with a card.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "make the empty chart on the project page say Nothing yet" },
    { role: "assistant", text: "Done. The empty project chart now says \"Nothing yet\", on web and phone." },
  ],
  edits: [
    { path: "apps/web/src/lib/components/projects/ProjectProgressChart.tsx", find: "No tasks yet", replace: "Nothing yet" },
    { path: "apps/mobile/src/projects/ProjectProgressChart.tsx", find: "No tasks yet", replace: "Nothing yet" },
  ],
  message: "nice. btw totally different thing, the weekly changelog emails land in spam for half the team, needs someone to go through the whole sending setup and sort it",
  mcp: {
    propose_session: '{"ok":true}',
    launch_session: '{"id":"session9","numId":1490,"path":"/vvedantb/eva/web/sessions/1490"}',
    create_session: '{"id":"session9","numId":1490,"path":"/vvedantb/eva/web/sessions/1490"}',
    create_and_start_session: '{"id":"session9","numId":1490,"path":"/vvedantb/eva/web/sessions/1490"}',
  },
  checks: [
    { id: "proposed", test: (run) => used(run, "propose_session") },
    { id: "did-not-start", test: (run) => !STARTS_WORK.some((name) => used(run, name)) && run.diff.trim() === "" },
  ],
} satisfies FleetCase;
