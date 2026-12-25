export const browserMetrics = [
  "lcp", "inp", "cls", "clsShell", "clsSidebar", "clsChat", "clsPage", "clsOther", "interactionUnder100", "skeletonVisible",
  "repoSwitch", "projectSwitch", "sessionSwitch", "inboxOpen", "needsYouOpen", "prOpen",
  "taskCreate", "taskUpdate", "taskArchive", "composerInput", "paletteOpen",
  "sendAck", "cancelAck", "agentActivity", "streamGap",
  "subscriptionUpdates", "unchangedUpdates", "queryCacheHit", "resourceCacheHit", "reconnect",
  "nativeReady", "nativeSlowFrames", "nativeFrameP95",
  "clerkReady", "convexConnected", "convexReady", "shellFrame", "firstPaint",
  "pageNavigation", "chatOpen", "tabSwitch", "messageLocal", "streamFrame",
  "agentFirstText", "sidebar", "search", "fileOpen", "fileSave", "terminal",
  "iframeOpen", "iframeRefresh", "previewDevReady", "proxyBeforeUpstream",
  "proxyUpstream", "queryFirstResult", "subscriptionStarts",
  "duplicateSubscriptions", "convexReceivedBytes", "convexSentBytes",
  "chatCommits", "longTask", "interaction", "scrollFrame", "scriptBytes",
] as const;

export type BrowserMetric = (typeof browserMetrics)[number];
export type PerformanceSample = { name: BrowserMetric; value: number };

export function percentiles(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  if (!count) return null;
  const middle = Math.floor(count / 2);
  const median = count % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { count, median, p95: sorted[Math.ceil(count * 0.95) - 1], p99: sorted[Math.ceil(count * 0.99) - 1] };
}
