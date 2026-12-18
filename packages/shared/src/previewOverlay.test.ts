import { describe, expect, test } from "bun:test";
import { clampPreviewCommentsDrawerOffset } from "./previewOverlay";

describe("comments drawer offset", () => {
  test("keeps the whole drawer inside the preview", () => {
    expect(
      clampPreviewCommentsDrawerOffset({ x: 900, y: -20 }, 1000, 600, 400, 300),
    ).toEqual({ x: 584, y: 0 });
    expect(
      clampPreviewCommentsDrawerOffset({ x: 100, y: 500 }, 1000, 600, 400, 300),
    ).toEqual({ x: 100, y: 284 });
  });

  test("a drawer as big as the preview cannot move; bad input is the default place", () => {
    expect(
      clampPreviewCommentsDrawerOffset({ x: 50, y: 50 }, 416, 316, 400, 300),
    ).toEqual({ x: 0, y: 0 });
    expect(
      clampPreviewCommentsDrawerOffset({ x: Number.NaN, y: 5 }, 1000, 600, 400, 300),
    ).toEqual({ x: 0, y: 5 });
  });
});
