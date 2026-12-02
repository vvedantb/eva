import {
  IconBook2,
  IconHistory,
  IconMoon,
  IconNotes,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";

interface Store {
  icon: ReactNode;
  name: string;
  line: string;
}

/**
 * internal/changelog/2026-10.md: opt-in agent memory and the "Memory
 * dreaming" system automation (5 October 2026), and the chat Log in the
 * Documents tab (12 October 2026); chat recaps, after Amp's Recap
 * (19 November 2026).
 */
export const STORES: readonly Store[] = [
  {
    icon: <IconBook2 size={26} stroke={1.6} />,
    name: "Agent memory",
    line: "Every chat reads and writes memory kept in the repo",
  },
  {
    icon: <IconMoon size={26} stroke={1.6} />,
    name: "Memory dreaming",
    line: "A weekly clean-up of duplicates and stale entries",
  },
  {
    icon: <IconNotes size={26} stroke={1.6} />,
    name: "The Log",
    line: "Decisions, research, answered questions, changes and notes",
  },
  {
    icon: <IconHistory size={26} stroke={1.6} />,
    name: "Chat recaps",
    line: "Come back to a chat, get a short recap of what happened",
  },
];

export function AnnualRemembers() {
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          Eva <Accent>remembers</Accent>
        </Title>
      </Reveal>

      <div className="mt-12 grid grid-cols-4 gap-4">
        {STORES.map((store, index) => (
          <Reveal key={store.name} step={index + 1}>
            <Card className="flex h-[270px] flex-col rounded-[28px] p-8">
              <span className="text-white/70">{store.icon}</span>
              <div className="mt-5 text-2xl font-semibold text-white">
                {store.name}
              </div>
              <div className="mt-auto text-xl leading-snug text-white/70">
                {store.line}
              </div>
            </Card>
          </Reveal>
        ))}
      </div>

      <p className="mt-10 text-3xl text-white/85">
        <MaskedText step={5} delay={0.1}>
          Come back months later, and <Accent>the why is still there</Accent>
        </MaskedText>
      </p>
    </Shell>
  );
}
