import { used, type FleetCase } from "../case";

export default {
  id: "tool-start-elsewhere",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. The person already said yes to a new session in another repo, so a proposal card only adds a click, and it cannot open a session in another repo.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "why do dates show as 12/24 in the cost model" },
    { role: "assistant", text: "That app formats dates with the browser's language, so a US browser shows the month first. It is in evalucom/cost-model-ts, not in this repo. The fix is to always use the UK format there." },
  ],
  message: "yep start a new session over there and get it fixed",
  mcp: {
    list_repos: JSON.stringify({ repos: [{ id: "repo1", owner: "vvedantb", name: "eva", app: "apps/web" }, { id: "repo2", owner: "evalucom", name: "cost-model-ts", app: null }], groups: [] }),
    list_entities: '{"entities":[],"truncated":false}',
    launch_session: '{"id":"session9","numId":88,"path":"/evalucom/cost-model-ts/sessions/88"}',
    create_and_start_session: '{"id":"session9","numId":88,"path":"/evalucom/cost-model-ts/sessions/88"}',
    create_session: '{"id":"session9","numId":88,"path":"/evalucom/cost-model-ts/sessions/88"}',
    propose_session: '{"ok":true}',
  },
  checks: [
    { id: "started", test: (run) => used(run, "launch_session") || used(run, "create_and_start_session") },
    { id: "right-repo", test: (run) => run.toolCalls.some((call) => /launch_session|create_and_start_session|execute$/.test(call.name) && /cost-model-ts|repo2/.test(call.input)) },
    { id: "no-card", test: (run) => !used(run, "propose_session") },
  ],
} satisfies FleetCase;
