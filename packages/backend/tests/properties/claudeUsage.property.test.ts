import { expect, test } from "bun:test";
import fc from "fast-check";
import { claudeUsageBodySchema, readClaudeUsageWindows } from "../../convex/_usageLimits/claudeUsage";

const resetSecondsArb = fc.integer({ min: 1_600_000_000, max: 2_000_000_000 });
const percentArb = fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined });

const limitArb = fc.record({
  kind: fc.constantFrom("session", "weekly_all", "weekly_scoped"),
  percent: percentArb,
  resetSeconds: resetSecondsArb,
  model: fc.constantFrom("Fable", "Opus", "Sonnet"),
});

type LimitInput = {
  kind: string;
  percent: number | undefined;
  resetSeconds: number;
  model: string;
};

function limitEntry(limit: LimitInput, resetsAt: number | string) {
  return {
    kind: limit.kind,
    ...(limit.percent === undefined ? {} : { percent: limit.percent }),
    resets_at: resetsAt,
    scope: { model: { display_name: limit.model } },
  };
}

function windowsOf(raw: object) {
  return readClaudeUsageWindows(claudeUsageBodySchema.parse(raw));
}

test("e1a38358f: a limit's reset time reads the same whether Claude sends epoch seconds or an ISO timestamp", () => {
  fc.assert(
    fc.property(fc.array(limitArb, { maxLength: 4 }), (limits) => {
      const asSeconds = windowsOf({ limits: limits.map((limit) => limitEntry(limit, limit.resetSeconds)) });
      const asIso = windowsOf({
        limits: limits.map((limit) => limitEntry(limit, new Date(limit.resetSeconds * 1000).toISOString())),
      });
      expect(asIso).toEqual(asSeconds);
    }),
  );
});

test("e1a38358f: the 5h and weekly windows read the same from the legacy keys and from limits[] session and weekly_all entries", () => {
  fc.assert(
    fc.property(percentArb, resetSecondsArb, percentArb, resetSecondsArb, (fivePercent, fiveReset, weekPercent, weekReset) => {
      const legacyWindow = (percent: number | undefined, seconds: number) => ({
        ...(percent === undefined ? {} : { utilization: percent }),
        resets_at: new Date(seconds * 1000).toISOString(),
      });
      const legacy = windowsOf({
        five_hour: legacyWindow(fivePercent, fiveReset),
        seven_day: legacyWindow(weekPercent, weekReset),
      });
      const fromLimits = windowsOf({
        limits: [
          limitEntry({ kind: "session", percent: fivePercent, resetSeconds: fiveReset, model: "" }, fiveReset),
          limitEntry({ kind: "weekly_all", percent: weekPercent, resetSeconds: weekReset, model: "" }, weekReset),
        ],
      });
      expect(fromLimits).toEqual(legacy);
    }),
  );
});
