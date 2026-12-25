import type { BrowserMetric, PerformanceSample } from "@eva/shared/performanceMetrics";

export const sampled = Boolean(
  import.meta.env.PROD && typeof window !== "undefined" &&
  navigator.doNotTrack !== "1" && !Reflect.get(navigator, "globalPrivacyControl") &&
  Math.random() < 0.1,
);
const pending: PerformanceSample[] = [];
const counts = new Map<BrowserMetric, number>();
const starts = new Map<BrowserMetric, number>();
const timings = new Map<string, BrowserMetric>([
  ["eva-clerk-ready", "clerkReady"], ["eva-convex-connected", "convexConnected"],
  ["eva-convex-ready", "convexReady"], ["eva-shell-frame", "shellFrame"],
  ["eva-preview-open-to-paint", "iframeOpen"], ["eva-preview-refresh-to-paint", "iframeRefresh"],
  ["first-contentful-paint", "firstPaint"],
]);

export function record(name: BrowserMetric, value: number) {
  if (!sampled || !Number.isFinite(value) || value < 0 || value > 1e9 || pending.length >= 48) return;
  if (pending.filter(item => item.name === name).length >= 6) return;
  pending.push({ name, value: Math.round(value * 100) / 100 });
}

export function count(name: BrowserMetric, amount = 1) {
  if (sampled) counts.set(name, (counts.get(name) ?? 0) + amount);
}

export function begin(name: BrowserMetric) {
  if (sampled) starts.set(name, performance.now());
}

export function finish(name: BrowserMetric, limit = 30000) {
  if (!sampled) return;
  const start = starts.get(name);
  starts.delete(name);
  if (start === undefined || document.hidden) return;
  requestAnimationFrame(() => {
    const elapsed = performance.now() - start;
    if (!document.hidden && elapsed <= limit) record(name, elapsed);
  });
}

const shiftRegions = ["clsShell", "clsSidebar", "clsChat", "clsPage", "clsOther"] as const satisfies BrowserMetric[];

function shiftRegion(node: Node | null): (typeof shiftRegions)[number] {
  const element = node instanceof Element ? node : node?.parentElement;
  const main = document.querySelector("main");
  if (!element || !main) return "clsOther";
  const box = element.getBoundingClientRect();
  const fillsMain = box.width >= main.clientWidth * 0.95 && box.height >= innerHeight * 0.95;
  if (element.contains(main) || (main.contains(element) && fillsMain)) return "clsShell";
  if (element.closest("[data-sidebar-card], [data-sidebar-rail]")) return "clsSidebar";
  if (element.closest("[data-chat-pane]")) return "clsChat";
  return main.contains(element) ? "clsPage" : "clsOther";
}

export function observeStartup() {
  if (!sampled || typeof PerformanceObserver === "undefined") return;
  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      const name = timings.get(entry.name);
      if (name) record(name, entry.entryType === "measure" ? entry.duration : entry.startTime);
      if (entry.entryType === "longtask") record("longTask", entry.duration);
      if (entry.entryType === "event") record("interaction", entry.duration);
      if (entry instanceof PerformanceResourceTiming && entry.initiatorType === "script") {
        count("scriptBytes", entry.encodedBodySize);
        if (entry.decodedBodySize > 0) record("resourceCacheHit", entry.transferSize === 0 ? 100 : 0);
      }
    }
  });
  for (const type of ["mark", "measure", "paint", "resource", "longtask", "event"]) {
    if (PerformanceObserver.supportedEntryTypes.includes(type))
      observer.observe({ type, buffered: true });
  }
  void import("web-vitals/attribution").then(({ onCLS, onINP, onLCP }) => {
    onCLS(({ value, attribution }) => {
      record("cls", value);
      const region = shiftRegions.find(name => name === attribution.largestShiftTarget);
      if (region) record(region, attribution.largestShiftValue ?? 0);
    }, { generateTarget: shiftRegion });
    onINP(metric => record("inp", metric.value));
    onLCP(metric => record("lcp", metric.value));
  }).catch(() => {});
  let inputs = 0;
  let fast = 0;
  const input = (event: Event) => {
    if (document.hidden || !event.isTrusted) return;
    const composer = event.type === "input" && event.target instanceof Element && event.target.closest("[data-chat-pane]");
    requestAnimationFrame(() => {
      if (document.hidden) return;
      const elapsed = performance.now() - event.timeStamp;
      if (composer) record("composerInput", elapsed);
      if (event.type === "input") return;
      inputs++;
      if (elapsed < 100) fast++;
      counts.set("interactionUnder100", Math.round(10000 * fast / inputs) / 100);
    });
  };
  for (const type of ["click", "keydown", "input"]) document.addEventListener(type, input, true);
  let previous = 0;
  window.addEventListener("scroll", () => {
    const now = performance.now();
    if (previous && now - previous < 250) record("scrollFrame", now - previous);
    previous = now;
  }, { passive: true, capture: true });
}

export function publishSamples(send: (samples: PerformanceSample[]) => Promise<void>) {
  if (!sampled) return;
  const flush = () => {
    const samples = pending.splice(0);
    for (const [name, value] of counts) {
      if (value <= 1e9) samples.push({ name, value });
    }
    counts.clear();
    if (samples.some(({ name }) => name !== "convexSentBytes" && name !== "convexReceivedBytes")) {
      void send(samples).catch(() => {});
    }
  };
  const hide = () => { if (document.hidden) queueMicrotask(flush); };
  const initial = setTimeout(flush, 10_000);
  const timer = setInterval(flush, 60_000);
  document.addEventListener("visibilitychange", hide);
  return () => {
    clearTimeout(initial);
    clearInterval(timer);
    document.removeEventListener("visibilitychange", hide);
    pending.length = 0;
    counts.clear();
    starts.clear();
  };
}
