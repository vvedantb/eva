import { clock, effect, frameLoop, init, surface } from "vgpu";
import type { FrameLoopHandle } from "vgpu";
import silkShader from "./ultraSilk.wgsl";

/**
 * Renders the silk shader into `canvas` until `signal` aborts. Reached only
 * through `import()`, which keeps `vgpu` out of the landing entry chunk.
 */
export async function startUltraSilkGpu(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onVisibleChange: (visible: boolean) => void,
) {
  const gpu = await init();
  if (signal.aborted) {
    gpu.dispose();
    return;
  }

  const listeners = new AbortController();
  let loop: FrameLoopHandle | undefined;
  let revealFrame: number | undefined;

  const dispose = () => {
    if (listeners.signal.aborted) return;
    listeners.abort();
    if (revealFrame !== undefined) cancelAnimationFrame(revealFrame);
    loop?.stop();
    gpu.dispose();
  };
  const fail = () => {
    onVisibleChange(false);
    dispose();
  };

  signal.addEventListener("abort", dispose, { signal: listeners.signal });
  gpu.onError(fail);
  void gpu.lost.then(() => {
    if (!listeners.signal.aborted) fail();
  });

  try {
    const canvasSurface = surface(gpu, canvas, {
      dpr: [1, 2],
      clearColor: [0.0235, 0.0235, 0.0235, 1],
    });
    const silk = effect(gpu, silkShader);
    const time = clock(gpu);
    const target = { x: 0.5, y: 0.5, cursor: 0 };
    const mouse = { ...target };

    const setUniforms = () => {
      silk.set({
        params: {
          resolution: canvasSurface.size,
          mouse: [mouse.x, mouse.y],
          time: time.time,
          cursor: mouse.cursor,
        },
      });
    };
    setUniforms();

    const syncLoop = () => {
      loop?.stop();
      loop = undefined;
      if (document.hidden) return;
      loop = frameLoop(gpu, (frame) => {
        try {
          const ease = 1 - Math.exp(-Math.min(time.deltaTime, 0.1) * 8);
          mouse.x += (target.x - mouse.x) * ease;
          mouse.y += (target.y - mouse.y) * ease;
          mouse.cursor += (target.cursor - mouse.cursor) * ease;
          setUniforms();
          frame.pass(canvasSurface, silk);
          revealFrame ??= requestAnimationFrame(() => onVisibleChange(true));
        } catch {
          fail();
        }
      });
    };

    window.addEventListener(
      "pointermove",
      (event) => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;
        // Outside the canvas the glow fades where it was, without chasing.
        const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
        target.cursor = inside ? 1 : 0;
        if (!inside) return;
        target.x = x;
        target.y = y;
      },
      { passive: true, signal: listeners.signal },
    );
    window.addEventListener(
      "pointerout",
      (event) => {
        // No related target means the pointer left the window or a touch ended.
        if (event.relatedTarget === null) target.cursor = 0;
      },
      { passive: true, signal: listeners.signal },
    );
    document.addEventListener("visibilitychange", syncLoop, {
      signal: listeners.signal,
    });
    syncLoop();
  } catch {
    fail();
  }
}
