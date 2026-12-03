import { Accent, Reveal, Shell, Title } from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";
import { Camera } from "../../_components/DeckCamera";
import type { CameraShot } from "../../_components/DeckCamera";
import { AnnADayStrip } from "../_parts/AnnADayStrip";
import type { AnnADayMark } from "../_parts/AnnADayStrip";

const WEEK_SHOTS: readonly CameraShot[] = [
  { rotateX: 5, translateZ: -40 },
  { rotateY: 5, rotateX: 3, x: 30 },
  {},
];

const DAYS: readonly string[] = ["11 Jan", "12 Jan", "13 Jan", "14 Jan"];

const MARKS: readonly AnnADayMark[] = [
  { day: 1, title: "Quick tasks", date: "12 January 2026", step: 1 },
  { day: 3, title: "Sessions", date: "14 January 2026", step: 2 },
];

export function AnnualFirstWeek() {
  return (
    <Shell className="justify-center py-14">
      <Reveal delay={0.1}>
        <Title size="md">Four days set the shape</Title>
      </Reveal>

      <Camera shots={WEEK_SHOTS} className="mt-14">
        <AnnADayStrip days={DAYS} marks={MARKS} />
      </Camera>

      <p className="mt-12 text-3xl leading-snug text-balance text-white/85">
        <MaskedText step={2} delay={0.7}>
          Eva still rests on <Accent>these two ideas</Accent>
        </MaskedText>
      </p>
      <p className="mt-4 text-2xl leading-snug text-white/70">
        <MaskedText step={3} delay={0.1}>
          And from the start, on every surface: data questions and a Chrome
          extension for bug reports
        </MaskedText>
      </p>
    </Shell>
  );
}
