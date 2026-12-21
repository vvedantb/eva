type PreviewFrame = Pick<HTMLIFrameElement, "dataset">;
const reloads = new WeakMap<PreviewFrame, number>();
let opening: { sandboxId: string; start: number } | undefined;

export function startPreviewOpen(sandboxId: string) {
  opening = { sandboxId, start: performance.now() };
}

export function startPreviewReload(frame: PreviewFrame) {
  reloads.set(frame, performance.now());
}

export function measurePreviewPaint(
  frame: PreviewFrame,
  timeOrigin: number,
  paintMs: number,
) {
  const reload = reloads.get(frame);
  const pending =
    opening?.sandboxId === frame.dataset.previewSandbox ? opening : undefined;
  const start = reload ?? pending?.start;
  const navigation = timeOrigin - performance.timeOrigin;
  const end = navigation + paintMs;
  if (
    start === undefined ||
    !Number.isFinite(end) ||
    navigation < start - 2 ||
    paintMs < 0 ||
    end > performance.now() + 2 ||
    end - start > 240_000 ||
    end < start
  )
    return;
  performance.measure(
    reload === undefined
      ? "eva-preview-open-to-paint"
      : "eva-preview-refresh-to-paint",
    { start, end },
  );
  reloads.delete(frame);
  if (pending) opening = undefined;
}
