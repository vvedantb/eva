import { m } from "motion/react";
import {
  Reveal,
  Shell,
  Title,
  useDeckStep,
} from "../../_components/DeckPrimitives";
import { Camera } from "../../_components/DeckCamera";
import type { CameraShot } from "../../_components/DeckCamera";
import {
  DUR,
  EASE,
  GridBackdrop,
  LEAVE,
  MaskedText,
  STAGGER,
  Sheen,
} from "../../_components/motion";
import type { AnnualPhase } from "../_parts/AnnualPhasePipeline";
import { AnnualPhasePipeline } from "../_parts/AnnualPhasePipeline";
import { MoA3AccentRoll } from "../_parts/MoA3AccentRoll";

const DESIGN_SHOTS: readonly CameraShot[] = [
  {},
  { rotateY: 10, translateZ: -40, x: -30 },
  { rotateY: 3, translateZ: 20 },
  {},
];

const PHASES: readonly AnnualPhase[] = [
  { label: "Spike", date: "6 Jul" },
  { label: "Neutral contract", date: "6 Jul" },
  { label: "Old provider behind it", date: "6 Jul" },
  { label: "New provider", date: "7 Jul" },
  { label: "Switched over", date: "25 Jul" },
  { label: "Old code removed", date: "29 Jul" },
];

const NOT_DONE: readonly string[] = [
  "7 plans shelved",
  "Terminal, desktop, volumes: deferred",
];

const seconds = (n: number) => (n / 100).toFixed(2);

export function AnnualDesign() {
  const step = useDeckStep();
  const shelved = step >= 3;

  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">Decided on paper first</Title>
      </Reveal>

      <div className="relative isolate mt-24">
        <m.div
          aria-hidden
          className="pointer-events-none absolute -inset-x-24 -inset-y-16 -z-10"
          initial={{ opacity: 0 }}
          animate={{ opacity: step >= 1 ? 1 : 0 }}
          transition={{ duration: DUR.hero, ease: EASE.out }}
        >
          <GridBackdrop variant="dots" cell={28} period={9} />
        </m.div>
        <Camera shots={DESIGN_SHOTS}>
          <AnnualPhasePipeline phases={PHASES} active={step >= 1} />
        </Camera>
      </div>

      <div className="mt-20 flex items-baseline justify-center gap-4">
        <MaskedText step={2} className="text-xl text-white/55">
          A 6GB workspace restores in
        </MaskedText>
        <Sheen step={2} delay={1.2} className="-my-2 rounded-lg py-2">
          <span className="text-5xl leading-none font-semibold tracking-[-0.02em]">
            <MoA3AccentRoll
              value={33}
              step={2}
              duration={1.3}
              delay={0.25}
              format={seconds}
              suffix="s"
            />
          </span>
        </Sheen>
      </div>

      <div className="mt-20 flex justify-center gap-4">
        {NOT_DONE.map((text, index) => (
          <m.div
            key={text}
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={
              shelved
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 0, y: 18, scale: 0.94 }
            }
            transition={
              shelved
                ? {
                    duration: DUR.slow,
                    ease: EASE.expo,
                    delay: index * STAGGER.block,
                  }
                : LEAVE
            }
            className="rounded-full bg-white/[0.08] px-6 py-3 text-[15px] text-white"
          >
            {text}
          </m.div>
        ))}
      </div>
    </Shell>
  );
}
