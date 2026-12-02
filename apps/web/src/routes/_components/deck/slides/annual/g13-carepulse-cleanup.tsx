import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";

const LABEL = "text-sm font-semibold tracking-[0.14em] text-white/45 uppercase";

interface Column {
  label: string;
  items: readonly string[];
}

/**
 * carepulse-ts, November 2026. Done: PRs #2962, #2947, #3093 and #3118 remove
 * 1,837 lines between them (git shortstat), #3118 removing Agentation; #3119
 * adds the Knip audit gate. In review: #3140, #2289, #3070, and drafts #3151
 * and #3152. Next: Eva quick tasks #308, #304, #301, #307, #278, plus
 * github.com/dmmulroy/anti-slop (Oxlint rules, vendored into the repo).
 */
export const CLEANUP_COLUMNS: readonly Column[] = [
  {
    label: "Done",
    items: [
      "Feature flags removed once live",
      "Agentation removed from every codebase",
      "Knip audit gate on every pull request",
    ],
  },
  {
    label: "In review",
    items: [
      "No-comments lint rule",
      "Mantine linter: no custom font sizes",
      "CI fails on new Mantine style props, diff only",
      "Convex query lint rules",
      "Tabs as nested routes",
      "Lint rules written as prompts, checked by Jev",
    ],
  },
  {
    label: "Next",
    items: [
      "Codex review on every pull request",
      "One shared UI package",
      "Dillon Mulroy's anti-slop lint rules",
      "No any, no casts, parse at the boundary",
    ],
  },
];

export function AnnualCarePulseCleanup() {
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">
          Leaving CarePulse <Accent>cleaner</Accent>
        </Title>
      </Reveal>

      <div className="mt-10 grid grid-cols-3 gap-4">
        {CLEANUP_COLUMNS.map((column, index) => (
          <Reveal key={column.label} step={index + 1}>
            <Card className="flex min-h-[300px] h-full flex-col gap-5 rounded-[28px] p-7">
              <div className={LABEL}>{column.label}</div>
              {index === 0 ? (
                <div className="text-4xl font-semibold text-white">
                  1,837 lines deleted
                </div>
              ) : null}
              <ul className="flex flex-col gap-3">
                {column.items.map((item) => (
                  <li key={item} className="text-lg leading-snug text-white/80">
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </Reveal>
        ))}
      </div>

      <p className="mt-10 text-3xl text-white/85">
        <MaskedText step={4} delay={0.1}>
          Small PRs behind flags: <Accent>launched with a switch</Accent>
        </MaskedText>
      </p>
    </Shell>
  );
}
