// oxlint-disable-next-line no-restricted-imports -- WebGPU starts only after mount, once the canvas exists in the browser.
import { useEffect, useRef, useState } from "react";
import { importUltraSilkGpu } from "./loadUltraSilkGpu";

/** WebGPU silk that fades in over the static SVG; stays invisible without WebGPU. */
export function LandingUltraSilkGpu() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !("gpu" in navigator)) return;
    const controller = new AbortController();

    void importUltraSilkGpu()
      .then(({ startUltraSilkGpu }) =>
        startUltraSilkGpu(canvas, controller.signal, setVisible),
      )
      .catch(() => {});

    return () => controller.abort();
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-1000 ${visible ? "opacity-100" : "opacity-0"}`}
    />
  );
}
