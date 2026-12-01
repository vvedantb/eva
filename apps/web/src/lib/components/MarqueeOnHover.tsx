import type { ReactNode } from "react";
import { cn } from "@vvedantb/ui";

const MARQUEE_SPEED_PX_PER_S = 60;
const MIN_DURATION_S = 0.5;
const MAX_DURATION_S = 5;

const hosts = new Set<HTMLElement>();
let observer: ResizeObserver | null = null;
let fontsWatched = false;

/**
 * Measures every given label in one pass: all reads, then all writes. A
 * write between two reads forces the browser to lay the page out again, so
 * measuring labels one by one costs one full layout per label (a board of
 * 80 cards spent ~350 ms on it).
 */
function measure(targets: Iterable<Element>) {
  const results: Array<{ host: HTMLElement; text: string; shift: number }> = [];
  for (const host of targets) {
    const inner = host.firstElementChild;
    if (!(host instanceof HTMLElement) || !(inner instanceof HTMLElement)) continue;
    results.push({
      host,
      text: inner.textContent ?? "",
      shift: Math.max(0, inner.scrollWidth - host.clientWidth),
    });
  }
  for (const { host, text, shift } of results) {
    const overflows = shift > 1;
    host.dataset.mqOverflow = overflows ? "true" : "false";
    host.title = overflows ? text : "";
    if (overflows) {
      const duration = Math.min(
        MAX_DURATION_S,
        Math.max(MIN_DURATION_S, shift / MARQUEE_SPEED_PX_PER_S),
      );
      host.style.setProperty("--mq-shift", `${shift}px`);
      host.style.setProperty("--mq-dur", `${duration}s`);
    }
  }
}

function sharedObserver(): ResizeObserver {
  observer ??= new ResizeObserver((entries) =>
    measure(entries.map((entry) => entry.target)),
  );
  if (!fontsWatched) {
    fontsWatched = true;
    void document.fonts.ready.then(() => measure(hosts));
  }
  return observer;
}

/**
 * Observes a label until it unmounts. Observing fires the shared observer
 * once, so a new label is measured with every other label of the same frame.
 * `text` is passed so a new text re-observes, and so re-measures, the label.
 */
function trackLabel(host: HTMLSpanElement, text: ReactNode) {
  void text;
  hosts.add(host);
  sharedObserver().observe(host);
  return () => {
    hosts.delete(host);
    sharedObserver().unobserve(host);
  };
}

/**
 * Single-line label that scrolls its hidden tail into view on hover, the same
 * look and CSS contract as `@vvedantb/ui`'s `MarqueeOnHover` (`marquee.css`:
 * `mq-host`, `mq-inner`, `data-mq-overflow`, `--mq-shift`, `--mq-dur`). It
 * measures every label through one shared `ResizeObserver` instead of one
 * observer and frame callback per label, so long lists do not thrash layout.
 */
export function MarqueeOnHover({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      ref={(host) => (host ? trackLabel(host, children) : undefined)}
      className={cn("mq-host", className)}
    >
      <span className="mq-inner">{children}</span>
    </span>
  );
}
