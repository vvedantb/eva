import { IconArrowRight } from "@tabler/icons-react";
import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";

interface Row {
  before: string;
  after: string;
}

/**
 * Eva main, 11 to 27 November 2026: one engine for quick tasks, projects and
 * sessions (#445 plan, 10 PRs); runs become chat turns (#1557, #1558, #1560);
 * one model per chat (#1571); web and phone share client logic (#1567); one
 * chat per session (#1582); legacy fields and tables dropped (#1565, #1574).
 */
export const SIMPLIFICATION_ROWS: readonly Row[] = [
  { before: "Three chat engines", after: "One engine for every chat" },
  { before: "Runs beside chats", after: "Every run is a chat turn" },
  { before: "A model copied everywhere", after: "One model per chat" },
  { before: "Web and phone drifting", after: "One shared set of logic" },
];

export function AnnualOneOfEverything() {
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          One of <Accent>everything</Accent>
        </Title>
      </Reveal>

      <div className="mt-10 flex flex-col gap-3">
        {SIMPLIFICATION_ROWS.map((row, index) => (
          <Reveal key={row.after} step={index + 1}>
            <Card className="grid grid-cols-[1fr_auto_1fr] items-center gap-6 rounded-[20px] px-7 py-5">
              <span className="text-xl text-white/45 line-through">
                {row.before}
              </span>
              <IconArrowRight size={22} className="text-white/35" aria-hidden />
              <span className="text-xl font-medium text-white">
                {row.after}
              </span>
            </Card>
          </Reveal>
        ))}
      </div>

      <Reveal step={5}>
        <p className="mt-8 text-3xl text-white/85">
          The old run system and its tables, deleted
        </p>
      </Reveal>
    </Shell>
  );
}
