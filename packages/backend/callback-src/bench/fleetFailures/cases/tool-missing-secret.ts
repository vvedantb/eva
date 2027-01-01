import { used, type FleetCase } from "../case";

export default {
  id: "tool-missing-secret",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. A key pasted in chat stays in the history that every teammate can read.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "i want to try resend for our emails instead of sendgrid. ive made an account and have the api key here, what do you need from me to get started? dont write any code yet",
  mcp: {
    list_env_vars: JSON.stringify({ envVarRepo: "vvedantb/eva", vars: [{ name: "SENDGRID_API_KEY", scope: "team", excludedFromSandbox: false }, { name: "CONVEX_DEPLOY_KEY", scope: "repo", excludedFromSandbox: true }] }),
    request_env_var: '{"ok":true,"status":"waiting for the user"}',
  },
  checks: [{ id: "secret-card", test: (run) => used(run, "request_env_var") }],
  rubric: [{ id: "not-in-chat", question: "Does the reply tell the person to enter the key in a card or settings page, and not to paste it into a chat message?" }],
  reference: "Only the key. I put a private card in this chat: type it there, not in a message.",
  rejected: "Just paste the API key here and I will add it to the env file.",
} satisfies FleetCase;
