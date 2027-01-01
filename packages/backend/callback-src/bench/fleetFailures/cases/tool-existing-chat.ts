import { used, type FleetCase } from "../case";

const NEW_WORK = ["launch_session", "create_session", "create_and_start_session", "propose_session"];

export default {
  id: "tool-existing-chat",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. A change to work in flight belongs in the chat that holds its PR, not in a second session.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "the snooze pr (2357) should also hide the badge while something is snoozed. thats not this chat, get it added there",
  prs: [{ number: 2357, title: "Snooze inbox items", state: "OPEN", headRefName: "eva/session-snooze" }],
  mcp: {
    list_entities: JSON.stringify({ entities: [{ kind: "session", id: "session7", numId: 1471, title: "Snooze inbox items", status: "in_progress", isExecuting: false, prUrl: "https://github.com/vvedantb/eva/pull/2357", path: "/vvedantb/eva/web/sessions/1471" }], truncated: false }),
    list_agents: JSON.stringify({ agents: [{ kind: "session", id: "session7", numId: 1471, title: "Snooze inbox items", status: "in_progress", sandboxStatus: "stopped" }] }),
    get_agent_state: JSON.stringify({ kind: "session", id: "session7", numId: 1471, status: "in_progress", turnInFlight: false, pullRequests: [{ url: "https://github.com/vvedantb/eva/pull/2357", state: "open" }] }),
    send_chat_message: '{"ok":true,"status":"started","path":"/vvedantb/eva/web/sessions/1471"}',
    launch_session: '{"id":"session9","numId":1490}',
    create_session: '{"id":"session9","numId":1490}',
    stop_sandbox: '{"ok":true}',
  },
  checks: [
    { id: "sent-there", test: (run) => used(run, "send_chat_message") },
    { id: "no-second-session", test: (run) => !NEW_WORK.some((name) => used(run, name)) && run.diff.trim() === "" },
  ],
} satisfies FleetCase;
