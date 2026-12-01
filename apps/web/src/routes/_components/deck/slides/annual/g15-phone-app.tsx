import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";

const LABEL = "text-sm font-semibold tracking-[0.14em] text-white/45 uppercase";

/**
 * apps/mobile git history, 2026. The first commit is 7 November (day 1). The Android
 * GitHub Releases workflow lands on 8 November, the phone UI matching the web
 * on 10 November (#1185) and the first commit tagged [release] on 12 November.
 */
export const MILESTONES: readonly { date: string; text: string }[] = [
  { date: "Day 1", text: "First commit" },
  { date: "Day 2", text: "Android builds ship from GitHub" },
  { date: "Day 4", text: "Looks like the web app, light and dark" },
  { date: "Day 6", text: "First release to phones" },
];

/** `apps/mobile` on 30 November 2026: .ts and .tsx files outside node_modules. */
export const SOURCE_FILES = "144";
const SOURCE_LINES = "24,162";

export function AnnualPhoneApp() {
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          The phone app, <Accent>built with AI</Accent>
        </Title>
      </Reveal>

      <div className="mt-14 grid grid-cols-4 gap-5">
        {MILESTONES.map((milestone, index) => (
          <Reveal key={milestone.date} step={index + 1}>
            <Card className="flex h-[200px] flex-col rounded-[28px] p-7">
              <div className={LABEL}>{milestone.date}</div>
              <div className="mt-auto text-2xl leading-snug font-semibold text-white">
                {milestone.text}
              </div>
            </Card>
          </Reveal>
        ))}
      </div>

      <p className="mt-12 text-3xl text-white/85">
        <MaskedText step={5} delay={0.1}>
          {SOURCE_LINES} lines across {SOURCE_FILES} files,{" "}
          <Accent>sharing</Accent> Eva&apos;s backend
        </MaskedText>
      </p>
      <p className="mt-6 text-3xl text-white/85">
        <MaskedText step={6} delay={0.1}>
          2026: no more localhost. 2027: <Accent>no more laptop</Accent>
        </MaskedText>
      </p>
    </Shell>
  );
}
