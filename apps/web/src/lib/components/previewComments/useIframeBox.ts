import { useLayoutEffect, useState } from "react";

/**
 * Where the preview shows, in host viewport px. `scale` is host px per page
 * CSS px: below 1 while a framed viewport shrinks the iframe to fit.
 */
export interface PreviewBox {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
}

/**
 * The hosted preview iframe's viewport box, kept current while it moves or
 * resizes. Null while there is no iframe, or after the owner hides (a hidden
 * `<Activity>` runs this cleanup), so body portals never float over nothing.
 */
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
