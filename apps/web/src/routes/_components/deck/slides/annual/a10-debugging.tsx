import { AnimatePresence, m } from "motion/react";
import { cn } from "@vvedantb/ui";
import {
  Reveal,
  Shell,
  Title,
  useDeckStep,
} from "../../_components/DeckPrimitives";
import {
  DUR,
  DrawPath,
  EASE,
  MaskedText,
  Sheen,
} from "../../_components/motion";
import { MoA3DebugClosing } from "../_parts/MoA3DebugClose";

interface Case {
  date: string;
  symptom: string;
  cause: string;
  fix: string;
}

const CASES: readonly Case[] = [
  {
    date: "10 Sep",
    symptom: "Signed out, still signed in",
    cause: "Two cookies, same name",
    fix: "Delete the old one first",
  },
  {
    date: "2 Sep",
    symptom: "Two hours, no reply",
    cause: "A stuck process held the lock",
    fix: "Three defects, three tests",
  },
  {
    date: "24 Aug",
    symptom: "A three-minute wait",
    cause: "Not the workspace — a stale setting",
    fix: "Wait, re-check, restart",
  },
];

const LABEL = "text-xs uppercase tracking-[0.18em] text-white/35";
const ENTER = { duration: DUR.hero, ease: EASE.expo };
const EXIT = { duration: DUR.base, ease: EASE.in };
const LINK_H = 32;

function CaseLink({ delay }: { delay: number }) {
  return (
    <DrawPath
      d={`M1 0 L1 ${LINK_H}`}
      width={2}
      height={LINK_H}
      delay={delay}
      duration={0.4}
      strokeWidth={1}
      color="rgba(255,255,255,0.4)"
      dot
    />
  );
}

function CaseLine({
  label,
  text,
  textClass,
  delay,
}: {
  label: string;
  text: string;
  textClass: string;
  delay: number;
}) {
  return (
    <div className="text-center">
      <m.div
        className={LABEL}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: DUR.base, ease: EASE.out, delay }}
      >
        {label}
      </m.div>
      <MaskedText
        delay={delay + 0.08}
        className={cn("mt-2 block leading-tight", textClass)}
      >
        {text}
      </MaskedText>
    </div>
  );
}

function CaseView({ item }: { item: Case }) {
  return (
    <m.div
      className="flex flex-col items-center"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0, transition: ENTER }}
      exit={{ opacity: 0, y: -10, transition: EXIT }}
    >
      <m.span
        className="rounded-full bg-white/[0.07] px-4 py-1.5 text-xs tabular-nums text-white/55"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: DUR.slow, ease: EASE.expo, delay: 0.1 }}
      >
        {item.date}
      </m.span>
      <CaseLink delay={0.2} />
      <CaseLine
        label="Symptom"
        text={item.symptom}
        textClass="text-xl text-white/60"
        delay={0.5}
      />
      <CaseLink delay={0.8} />
      <Sheen delay={1.6} className="-mx-4 rounded-lg px-4">
        <CaseLine
          label="Cause"
          text={item.cause}
          textClass="text-xl font-medium text-white/95"
          delay={1.1}
        />
      </Sheen>
      <CaseLink delay={1.45} />
      <CaseLine
        label="Fix"
        text={item.fix}
        textClass="text-lg text-white/70"
        delay={1.75}
      />
    </m.div>
  );
}

export function AnnualDebugging() {
  const step = useDeckStep();

  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">Symptom, cause, then a test</Title>
      </Reveal>

      <div className="mt-14 grid w-full grid-cols-3 gap-10">
        {CASES.map((item, index) => (
          <div key={item.date} className="min-h-[300px]">
            <AnimatePresence>
              {step >= index ? <CaseView item={item} /> : null}
            </AnimatePresence>
          </div>
        ))}
      </div>

      <div className="relative mt-6 h-[160px] w-full">
        <AnimatePresence>
          {step >= CASES.length ? <MoA3DebugClosing /> : null}
        </AnimatePresence>
      </div>
    </Shell>
  );
}
