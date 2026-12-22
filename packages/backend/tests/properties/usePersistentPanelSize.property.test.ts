import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  BOTTOM_PANEL_ID,
  LEFT_PANEL_ID,
  RIGHT_PANEL_ID,
  TOP_PANEL_ID,
  isCollapsedPanelSize,
  panelPercentage,
  usableExpandedPanelSize,
} from "../../../../apps/web/src/lib/hooks/usePersistentPanelSize";

const reportedSizeArb = fc.oneof(
  fc.double({ min: 0, max: 10_000, noNaN: true }),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY),
);

const placementArb = fc.constantFrom<"left" | "right" | "top" | "bottom">(
  "left",
  "right",
  "top",
  "bottom",
);

test("365f04e19: a panel's share of its group is either unknown or a finite percentage between 0 and 100", () => {
  fc.assert(
    fc.property(
      reportedSizeArb,
      reportedSizeArb,
      reportedSizeArb,
      reportedSizeArb,
      placementArb,
      (left, right, top, bottom, panel) => {
        const share = panelPercentage(
          {
            [LEFT_PANEL_ID]: left,
            [RIGHT_PANEL_ID]: right,
            [TOP_PANEL_ID]: top,
            [BOTTOM_PANEL_ID]: bottom,
          },
          panel,
        );
        if (share === null) return;
        expect(Number.isFinite(share)).toBe(true);
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(100);
      },
    ),
  );
});

const railArb = fc
  .record({
    collapsedSizePx: fc.integer({ min: 1, max: 200 }),
    extraMinPx: fc.integer({ min: 2, max: 600 }),
    groupWidthPx: fc.integer({ min: 1, max: 4000 }),
  })
  .map(({ collapsedSizePx, extraMinPx, groupWidthPx }) => ({
    collapsedSizePx,
    minSizePx: collapsedSizePx + extraMinPx,
    groupWidthPx,
  }));

test("80042bee7: a rail panel narrower than its expanded minimum still counts as collapsed", () => {
  fc.assert(
    fc.property(railArb, fc.double({ min: 0, max: 1, noNaN: true }), (rail, fraction) => {
      const inPixels = fraction * rail.minSizePx * 0.999;
      const size = {
        inPixels,
        asPercentage: (inPixels / rail.groupWidthPx) * 100,
      };
      expect(isCollapsedPanelSize(size, rail.collapsedSizePx, rail.minSizePx)).toBe(true);
    }),
  );
});

test("80042bee7: the width restored on expand is the default or at least the panel's minimum width", () => {
  fc.assert(
    fc.property(railArb, fc.double({ min: 0, max: 100, noNaN: true }), (rail, storedPercentage) => {
      const defaultSize = "30%";
      const restored = usableExpandedPanelSize(
        `${storedPercentage}%`,
        defaultSize,
        rail.minSizePx,
        rail.groupWidthPx,
      );
      if (restored === defaultSize) return;
      const pixels = (Number(restored.slice(0, -1)) / 100) * rail.groupWidthPx;
      expect(pixels + 1).toBeGreaterThanOrEqual(rail.minSizePx);
    }),
  );
});
