import { measurePreviewPaint, startPreviewOpen, startPreviewReload } from "@/lib/utils/previewTiming";

const root = document.getElementById("root");
const frame = document.createElement("iframe");
const target = new URL(location.search.slice(1));
frame.dataset.previewSandbox = "fixture";
window.addEventListener("message", ({ source, origin, data }) => {
  if (source !== frame.contentWindow || origin !== target.origin || data.type !== "eva-preview-paint") return;
  measurePreviewPaint(frame, data.timeOrigin, data.paintMs);
  if (performance.getEntriesByName("eva-preview-refresh-to-paint").length) return;
  startPreviewReload(frame);
  frame.src = target.href;
});
startPreviewOpen("fixture");
frame.src = target.href;
root.append(frame);
