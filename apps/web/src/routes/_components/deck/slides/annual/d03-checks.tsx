import {
  Accent,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";
import { DropList } from "./d04-frontend-perf";
import type { Drop } from "./d04-frontend-perf";

/**
 * Sources: internal/changelog/2026-11.md, entries "Typecheck runs on tsrs"
 * (18 November 2026, web app, same program checked before and after) and
 * "Tooling on Bun" (20 November 2026, 2,947 tests, series against parallel).
 */
const DROPS: readonly Drop[] = [
  {
    label: "Type check, web app",
    before: 9.1,
    beforeText: "9.1",
    after: 2.7,
    decimals: 1,
    unit: "seconds",
  },
  {
    label: "All tests",
    before: 63,
    beforeText: "63",
    after: 6,
    decimals: 0,
    unit: "seconds",
  },
];

export function AnnualFastChecks() {
  return (
    <Shell className="py-14">
      <Reveal>
        <Title size="md">Checks that agents wait on</Title>
      </Reveal>
      <DropList drops={DROPS} />
      <p className="mt-8 text-center text-3xl text-white/85">
        <MaskedText step={3} delay={0.1}>
          Quicker CI: <Accent>a smaller bill</Accent>, less waiting
        </MaskedText>
      </p>
    </Shell>
  );
}
