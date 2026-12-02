import { m } from "motion/react";
import {
  Accent,
  Card,
  Reveal,
  Shell,
  Stagger,
  StaggerItem,
  Title,
} from "../../_components/DeckPrimitives";
import {
  BRAND_GRADIENT,
  CountRoll,
  DUR,
  EASE,
  GridBackdrop,
  Spotlight,
} from "../../_components/motion";

interface Stat {
  value: number;
  label: string;
  delay: number;
  accent?: boolean;
}

/**
 * Eva main branch and Eva production records, 11 January to 30 November 2026.
 * Sessions leave out the 772 quick tasks and projects moved into sessions on
 * 11 November; release notes count changelog entries, old and new format.
 * GitHub stars are the vvedantb/eva repository count on 30 November 2026.
 */
export const HEADLINE: Stat[] = [
  { value: 5886, label: "changes shipped", delay: 0.55, accent: true },
  { value: 1053, label: "quick tasks raised", delay: 0.75 },
  { value: 847, label: "sessions", delay: 0.87 },
  { value: 2084, label: "release notes written", delay: 0.99 },
];

const SECONDARY: Stat[] = [
  { value: 16, label: "people with accounts", delay: 0 },
  { value: 21, label: "automations running", delay: 0.08 },
  { value: 775, label: "automation runs", delay: 0.16 },
  { value: 136, label: "documents written", delay: 0.24 },
  { value: 100, label: "GitHub stars", delay: 0.32 },
];

const NUMBER_CLASS =
  "text-6xl leading-none font-semibold tracking-[-0.03em] tabular-nums";

const LIGHT = [
  { x: 180, y: 296, size: 520 },
  { x: 640, y: 472, size: 900 },
];

export function AnnualNumbers() {
  return (
    <Shell className="isolate py-12">
      <Spotlight shots={LIGHT} />
      <Reveal>
        <Title size="md">What the year has produced</Title>
      </Reveal>

      <m.div
        aria-hidden
        className="mt-7 h-px w-40 origin-left rounded-full"
        style={{ background: BRAND_GRADIENT }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: DUR.hero, ease: EASE.expo, delay: 0.35 }}
      />

      <div className="relative isolate mt-28">
        <GridBackdrop
          variant="dots"
          cell={28}
          period={9}
          className="-inset-8"
        />

        <Stagger
          delayChildren={0.45}
          staggerChildren={0.12}
          className="grid grid-cols-4 gap-6"
        >
          {HEADLINE.map((stat) => (
            <StaggerItem key={stat.label}>
              <div className={NUMBER_CLASS}>
                {stat.accent ? (
                  <Accent>
                    <CountRoll
                      value={stat.value}
                      duration={1.7}
                      delay={stat.delay}
                    />
                  </Accent>
                ) : (
                  <CountRoll
                    value={stat.value}
                    duration={1.5}
                    delay={stat.delay}
                  />
                )}
              </div>
              <div className="mt-3 text-base text-white/50">{stat.label}</div>
            </StaggerItem>
          ))}
        </Stagger>

        <Reveal step={1} distance={24} className="mt-20">
          <Card>
            <Stagger
              step={1}
              delayChildren={0.15}
              staggerChildren={0.08}
              className="grid grid-cols-5 gap-6"
            >
              {SECONDARY.map((stat) => (
                <StaggerItem key={stat.label}>
                  <div className="text-4xl leading-none font-semibold tracking-[-0.03em] tabular-nums">
                    <CountRoll
                      value={stat.value}
                      step={1}
                      duration={1.3}
                      delay={0.25 + stat.delay}
                    />
                  </div>
                  <div className="mt-2 text-base text-white/50">
                    {stat.label}
                  </div>
                </StaggerItem>
              ))}
            </Stagger>
          </Card>
        </Reveal>
      </div>
    </Shell>
  );
}
