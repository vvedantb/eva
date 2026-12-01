import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";

interface Feature {
  name: string;
  line: string;
}

/**
 * internal/changelog 2026-06 to 2026-11: hosted artifacts (17 June), prompt
 * stash (30 July), voice dictation (2 and 25 August), custom tabs (September),
 * secret requests (6 October), subagent threads (16 October) and the Inbox
 * "Needs you" view (25 November).
 */
export const ROWS: readonly (readonly Feature[])[] = [
  [
    { name: "Subagents", line: "Each one opens as its own thread" },
    { name: "Secret requests", line: "Asked in chat, saved encrypted, never shown" },
    { name: "Voice dictation", line: "Fillers and self-corrections cleaned up" },
    { name: "Prompt stash", line: "Cmd+S parks a draft for later" },
  ],
  [
    { name: "Artifacts", line: "Live dashboards hosted in Eva, with saved state" },
    { name: "Sandbox tabs", line: "Terminal, editor, desktop and custom tabs" },
    { name: "Inbox", line: "Opens on what needs you" },
  ],
];

export function AnnualAroundChat() {
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          Everything <Accent>around</Accent> the chat
        </Title>
      </Reveal>

      <div className="mt-12 flex flex-col gap-4">
        {ROWS.map((row, index) => (
          <Reveal key={row[0]?.name} step={index + 1}>
            <div className="grid grid-cols-4 gap-4">
              {row.map((feature) => (
                <Card
                  key={feature.name}
                  className="flex h-[150px] flex-col rounded-[24px] p-6"
                >
                  <div className="text-xl font-semibold text-white">
                    {feature.name}
                  </div>
                  <div className="mt-auto text-lg leading-snug text-white/65">
                    {feature.line}
                  </div>
                </Card>
              ))}
            </div>
          </Reveal>
        ))}
      </div>
    </Shell>
  );
}
