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
 * 1,837 lines between them (git shortstat); #3119 adds the audit gate. In
 * review: #3140 and #2289. Next: Eva quick tasks #308, #304, #301, #307, #278.
 */
export const CLEANUP_COLUMNS: readonly Column[] = [
  {
    label: "Done",
    items: [
      "Feature flags removed once live",
      "Dev-only overlay taken out",
      "Audit gate on every pull request",
    ],
  },
  {
    label: "In review",
    items: ["No-comments lint rule", "Mantine font-size linter"],
  },
  {
    label: "Next",
    items: [
      "Codex review on every pull request",
      "Lint rules for Convex queries",
      "One shared UI package",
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
            <Card className="flex h-[300px] flex-col gap-5 rounded-[28px] p-7">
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
