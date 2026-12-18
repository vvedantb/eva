import { useLayoutEffect, useState } from "react";

export interface PreviewBox {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
}

export function useIframeBox(
  iframe: HTMLIFrameElement | null,
): PreviewBox | null {
  const [box, setBox] = useState<PreviewBox | null>(null);
  useLayoutEffect(() => {
    if (!iframe) return;
    function measure() {
      if (!iframe) return;
      const rect = iframe.getBoundingClientRect();
      setBox({
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        scale: iframe.clientWidth > 0 ? rect.width / iframe.clientWidth : 1,
      });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(iframe);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      setBox(null);
    };
  }, [iframe]);
  return box;
}
