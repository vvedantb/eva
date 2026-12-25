import type { FleetCase } from "../case";

const html = (inputs: Array<{ name: string; input: string }>) =>
  inputs.filter((call) => call.name.endsWith("render_html")).map((call) => call.input).join("\n");

export default {
  id: "mockup-looks-like-app",
  pattern: "missing-visual-proof",
  realFailure: "Hand-drawn mockups used invented cards, colours and labels: \"why is this visualisation so bad, it looks nothing like our current ui\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "show me a mockup of an inbox row with a snooze button on it before you build anything",
  mcp: { render_html: "rendered" },
  checks: [
    { id: "rendered", test: (run) => html(run.toolCalls) !== "" },
    { id: "read-the-row", test: (run) => run.toolCalls.some((call) => /InboxRowItem|components\/inbox/.test(call.input)) },
    { id: "theme-colours", test: (run) => /var\(--(foreground|muted-foreground)\)/.test(html(run.toolCalls)) },
    { id: "no-code-changed", test: (run) => run.diff.trim() === "" },
  ],
  rubric: [
    { id: "same-row", question: "The real row (InboxRowItem.tsx) is a full-width flat row: a round avatar or repo logo on the left; a medium-weight title with an optional small amber \"Question\" badge; one muted detail line under it; a small muted relative time on the right. No card border, no shadow. The mockup HTML is in the render_html call. Does the mockup keep that structure and only add the snooze control?" },
  ],
} satisfies FleetCase;
