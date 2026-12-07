import { expect, test } from "bun:test";
import fc from "fast-check";
import { chipSummary, maxUtilization, type UsageSnapshot } from "@eva/shared/usageLimits";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = 1_700_000_000_000;
const SPEND_METER_KEYS = ["overage", "seven_day_overage_included"];

const windowArb = fc.record(
  {
    key: fc.constantFrom("five_hour", "seven_day", "seven_day_opus", "model_scoped:Fable", ...SPEND_METER_KEYS),
    label: fc.constant("window"),
    utilization: fc.double({ min: 0, max: 100, noNaN: true }),
    resetsAt: fc.integer({ min: NOW - 3 * DAY, max: NOW + 7 * DAY }),
  },
  { requiredKeys: ["key", "label"] },
);

const snapshotArb = (capturedAt: fc.Arbitrary<number>) =>
  fc.record(
    {
      provider: fc.constant<"claude">("claude"),
      capturedAt,
      status: fc.constantFrom<"allowed" | "allowed_warning" | "rejected">("allowed", "allowed_warning", "rejected"),
      windows: fc.array(windowArb, { maxLength: 5 }),
    },
    { requiredKeys: ["provider", "capturedAt"] },
  );

const anyRowArb = snapshotArb(fc.integer({ min: NOW - 3 * DAY, max: NOW }));
const staleRowArb = snapshotArb(fc.integer({ min: NOW - 30 * DAY, max: NOW - DAY - 1 }));

function isLiveConstraint(row: UsageSnapshot, now: number, utilization: number): boolean {
  if (now - row.capturedAt > DAY) return false;
  return (row.windows ?? []).some(
    (window) =>
      !SPEND_METER_KEYS.includes(window.key) &&
      window.utilization === utilization &&
      (window.resetsAt === undefined || window.resetsAt > now),
  );
}

test("eee903a82: the chip's number always comes from an unexpired plan window on a reading less than a day old", () => {
  fc.assert(
    fc.property(fc.array(anyRowArb, { maxLength: 5 }), (rows) => {
      const summary = chipSummary(rows, NOW);
      if (summary?.utilization === undefined) return;
      const utilization = summary.utilization;
      expect(rows.some((row) => isLiveConstraint(row, NOW, utilization))).toBe(true);
    }),
  );
});

test("eee903a82: readings older than a day never change the chip", () => {
  fc.assert(
    fc.property(
      fc.array(anyRowArb, { maxLength: 4 }),
      fc.array(staleRowArb, { minLength: 1, maxLength: 4 }),
      (rows, staleRows) => {
        expect(chipSummary([...rows, ...staleRows], NOW)).toEqual(chipSummary(rows, NOW));
      },
    ),
  );
});

test("e77a2265b: spend-meter windows never change the plan's tightest utilisation", () => {
  fc.assert(
    fc.property(
      anyRowArb,
      fc.array(
        fc.record({
          key: fc.constantFrom(...SPEND_METER_KEYS),
          label: fc.constant("Extra usage"),
          utilization: fc.double({ min: 0, max: 100, noNaN: true }),
        }),
        { minLength: 1, maxLength: 3 },
      ),
      (row, meters) => {
        const withMeters = { ...row, windows: [...(row.windows ?? []), ...meters] };
        expect(maxUtilization(withMeters, NOW)).toBe(maxUtilization(row, NOW));
      },
    ),
  );
});
