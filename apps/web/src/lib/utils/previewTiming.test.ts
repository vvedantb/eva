import { expect, test } from "bun:test";
import {
  measurePreviewPaint,
  startPreviewOpen,
  startPreviewReload,
} from "./previewTiming";

test("only the matching sandbox and a new navigation can finish an open timer", () => {
  const frame = { dataset: { previewSandbox: "one" } };
  const name = "eva-preview-open-to-paint";
  performance.clearMeasures(name);
  startPreviewOpen("one");
  measurePreviewPaint(frame, performance.timeOrigin - 5000, 10);
  const now = performance.timeOrigin + performance.now();
  measurePreviewPaint({ dataset: { previewSandbox: "other" } }, now, 0);
  expect(performance.getEntriesByName(name)).toHaveLength(0);
  measurePreviewPaint(frame, now, 0);
  measurePreviewPaint(frame, now, 0);
  expect(performance.getEntriesByName(name)).toHaveLength(1);
  startPreviewReload(frame);
  measurePreviewPaint(frame, performance.timeOrigin + performance.now(), 0);
  expect(
    performance.getEntriesByName("eva-preview-refresh-to-paint"),
  ).toHaveLength(1);
});
