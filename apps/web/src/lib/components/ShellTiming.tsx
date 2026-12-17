import { useEffect } from "react";

export function ShellTiming() {
  useEffect(() => {
    if (performance.getEntriesByName("eva-shell-frame").length) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        performance.measure("eva-shell-frame", { start: 0 });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
