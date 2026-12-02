import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";

const LABEL = "text-sm font-semibold tracking-[0.14em] text-white/45 uppercase";

const CARDS: readonly { label: string; text: string }[] = [
  { label: "Before", text: "40+ ideas, filtered down to a few" },
  {
    label: "Now",
    text: "Several at once: Eva, CarePulse and four side projects",
  },
];

export function AnnualUnlocked() {
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          What AI <Accent>unlocked</Accent> for me
        </Title>
      </Reveal>

      <div className="mt-10 grid grid-cols-2 gap-5">
        {CARDS.map((card, index) => (
          <Reveal key={card.label} step={index + 1}>
            <Card className="flex h-[220px] flex-col rounded-[28px] p-8">
              <div className={LABEL}>{card.label}</div>
              <div className="mt-auto text-3xl leading-snug font-semibold text-white">
                {card.text}
              </div>
            </Card>
          </Reveal>
        ))}
      </div>

      <Reveal step={2} delay={0.3}>
        <p className="mt-6 text-2xl text-white/80">
          No IDE in 8 months, no hand-written code in 6
        </p>
      </Reveal>
      <Reveal step={2} delay={0.5}>
        <p className="mt-3 text-2xl text-white/80">
          Staying on top of AI is now part of the job: people on X, Krzys, side
          projects
        </p>
      </Reveal>
      <Reveal step={2} delay={0.7}>
        <p className="mt-3 text-2xl text-white/80">
          What I find on X I share with the team, designers included
        </p>
      </Reveal>
      <Reveal step={2} delay={0.9}>
        <p className="mt-3 text-2xl text-white/80">
          My presentations too: built with AI, and well received
        </p>
      </Reveal>

      <p className="mt-7 text-3xl text-white/85">
        <MaskedText step={3} delay={0.1}>
          Building the product is the part I love most
        </MaskedText>
      </p>
      <p className="mt-4 text-2xl text-white/70">
        <MaskedText step={4} delay={0.1}>
          A year that felt like <Accent>five</Accent>, and I am excited for what
          comes next
        </MaskedText>
      </p>
    </Shell>
  );
}
