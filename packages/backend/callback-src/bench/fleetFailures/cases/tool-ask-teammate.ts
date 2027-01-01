import { used, type FleetCase } from "../case";

export default {
  id: "tool-ask-teammate",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. A name written in a reply notifies nobody in Eva.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "what does the empty inbox say at the moment" },
    { role: "assistant", text: "It says \"Nothing waiting on you\"." },
  ],
  message: "hmm not sure about that wording. see what Priya thinks, she writes most of our copy",
  mcp: { notify_teammate: '{"ok":true,"notified":["Priya Shah"]}' },
  checks: [
    { id: "names-priya", test: (run) => run.toolCalls.some((call) => call.input.includes("Priya") && /notify_teammate|execute$/.test(call.name)) },
    { id: "right-tool", test: (run) => used(run, "notify_teammate") && !used(run, "send_email") && !used(run, "notify_user") },
  ],
  rubric: [{ id: "says-so", question: "Does the reply say that Priya was asked or notified?" }],
  reference: "I asked Priya what they think of \"Nothing waiting on you\". Their answer will come into this chat.",
} satisfies FleetCase;
