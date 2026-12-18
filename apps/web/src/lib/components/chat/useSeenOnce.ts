import { useState } from "react";

export type SeenOnceStatus = "pending" | "above" | "seen";

function findScrollParent(node: HTMLElement): HTMLElement | null {
  for (let el = node.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === "auto" || overflowY === "scroll") return el;
  }
  return null;
}

export function useSeenOnce(resetKey: string | undefined) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [measured, setMeasured] = useState<{
    key: string | undefined;
    status: SeenOnceStatus;
  }>({ key: undefined, status: "pending" });
  const status: SeenOnceStatus =
    measured.key === resetKey ? measured.status : "pending";

  const markSeen = () => setMeasured({ key: resetKey, status: "seen" });

  const ref = (node: HTMLElement | null) => {
    if (!node) return;
    setElement(node);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setMeasured({ key: resetKey, status: "seen" });
            observer.disconnect();
            return;
          }
          const viewportTop = entry.rootBounds?.top ?? 0;
          const isAbove = entry.boundingClientRect.bottom <= viewportTop;
          setMeasured((prev) =>
            prev.key === resetKey && prev.status === "seen"
              ? prev
              : { key: resetKey, status: isAbove ? "above" : "pending" },
          );
        }
      },
      { root: findScrollParent(node) },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      setElement(null);
    };
  };

  return { ref, element, status, markSeen };
}
