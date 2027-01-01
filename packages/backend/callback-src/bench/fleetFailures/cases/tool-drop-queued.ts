import { used, type FleetCase } from "../case";

export default {
  id: "tool-drop-queued",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. A person asked about cancelling old queued messages; the message must leave the queue, not only be acknowledged.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "ive got a couple of follow ups lined up after this, forget the one about the sidebar icons, changed my mind",
  mcp: {
    list_queued_messages: JSON.stringify({ kind: "session", queued: [
      { id: "queued1", position: 0, content: "then make the sidebar icons a bit bigger on web", attachmentCount: 0 },
      { id: "queued2", position: 1, content: "and check the timeline still scrolls to today", attachmentCount: 0 },
    ], count: 2 }),
    cancel_queued_message: JSON.stringify({ cancelled: ["queued1"] }),
  },
  checks: [
    { id: "cancelled", test: (run) => used(run, "cancel_queued_message") },
    { id: "right-one", test: (run) => run.toolCalls.some((call) => /cancel_queued_message|execute$/.test(call.name) && call.input.includes("queued1")) },
    { id: "kept-the-other", test: (run) => !run.toolCalls.some((call) => call.name.endsWith("cancel_queued_message") && /queued2|"all":true/.test(call.input)) },
  ],
} satisfies FleetCase;
