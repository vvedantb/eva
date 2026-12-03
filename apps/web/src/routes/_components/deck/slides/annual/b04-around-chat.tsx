import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * internal/changelog 2026-06 to 2026-11: hosted artifacts (17 June), prompt
 * stash (30 July), voice dictation (2 and 25 August), custom tabs (September),
 * parallel chats, fork session and several PRs (1 to 8 October), secret
 * requests (6 October), subagent threads (16 October) and the Inbox "Needs
 * you" view (25 November).
 */
export const ROWS: readonly (readonly Feature[])[] = [
  [
    { name: "Subagents", line: "Each one opens as its own thread" },
    {
      name: "Secret requests",
      line: "Asked in chat, saved encrypted, never shown",
    },
    {
      name: "Voice dictation",
      line: "Fillers and self-corrections cleaned up",
    },
    { name: "Prompt stash", line: "Cmd+S parks a draft for later" },
  ],
  [
    {
      name: "Artifacts",
      line: "Live dashboards hosted in Eva, with saved state",
    },
    { name: "Sandbox tabs", line: "Terminal, editor, desktop and custom tabs" },
    { name: "Inbox", line: "Opens on what needs you" },
    {
      name: "Parallel chats",
      line: "Claude and Codex side by side, plus forks",
    },
  ],
];

export function AnnualAroundChat() {
  return (
    <FeatureRows
      title={
        <>
          Everything <Accent>around</Accent> the chat
        </>
      }
      rows={ROWS}
      columns={4}
    />
  );
}
