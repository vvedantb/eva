const percentile = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1];
function distribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return { p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95), p99: percentile(sorted, 0.99) };
}

export function profile(events, options = {}) {
  const groups = new Map();
  const mutations = new Map();
  const queries = [];
  let first = Infinity;
  let last = 0;
  for (const event of events) {
    const { kind, identifier, executionTime, executionTimestamp, usageStats, udfType, requestId } = event;
    if (kind !== "Completion" || !usageStats || !Number.isFinite(executionTime)) continue;
    const { databaseReadDocuments: docs, databaseReadBytes: reads, databaseWriteBytes: writes } = usageStats;
    if (![docs, reads, writes, executionTimestamp].every(Number.isFinite)) throw new Error("Missing database counters");
    first = Math.min(first, executionTimestamp);
    last = Math.max(last, executionTimestamp);
    const name = udfType !== "HttpAction" && typeof identifier === "string" && /^[\w./:-]+$/.test(identifier)
      ? identifier : "HTTP";
    const key = udfType + " " + name;
    if (!groups.has(key)) groups.set(key, {
      name, type: udfType, calls: 0, failures: 0, hits: 0, documents: 0, readBytes: 0, writeBytes: 0,
      relatedQueries: 0, relatedReads: 0, duration: [], rows: [],
    });
    const row = groups.get(key);
    row.calls++;
    if (event.error) row.failures++;
    if (event.cachedResult) row.hits++;
    row.documents += docs;
    row.readBytes += reads;
    row.writeBytes += writes;
    row.duration.push(executionTime * 1000);
    row.rows.push(docs);
    if (udfType === "Mutation" && requestId && !event.parentExecutionId) mutations.set(requestId, row);
    if (udfType === "Query" && requestId) queries.push({ requestId, docs });
  }
  for (const { requestId, docs } of queries) {
    const mutation = mutations.get(requestId);
    if (mutation) {
      mutation.relatedQueries++;
      mutation.relatedReads += docs;
    }
  }
  const functions = Array.from(groups.values(), ({ duration, rows, ...row }) => ({
    ...row, ms: distribution(duration.map(ms => Math.round(ms * 100) / 100)), reads: distribution(rows),
    maxMs: Math.ceil(duration.reduce((max, ms) => Math.max(max, ms), 0) * 100) / 100,
    over250: duration.filter(ms => ms > 250).length,
    over500: duration.filter(ms => ms > 500).length,
    cacheHitPct: row.type === "Query" ? Math.round(row.hits * 1000 / row.calls) / 10 : undefined,
  })).sort((a, b) => b.readBytes + b.writeBytes - a.readBytes - a.writeBytes);
  const bytes = functions.reduce((sum, row) => sum + row.readBytes + row.writeBytes, 0);
  const active = options.activeUsers;
  const cost = rate => bytes / 1e9 * rate;
  const rates = Number.isFinite(options.price) && options.price >= 0 ? { custom: options.price } : { starter: 0.22, professional: 0.2 };
  const costs = divisor => Object.fromEntries(Object.entries(rates).map(([plan, rate]) => [plan, cost(rate) / divisor]));
  return {
    first, last, bytes, activeUsers: active, estimatedOverageUsd: costs(1),
    estimatedUsdPerActiveUser: active > 0 ? costs(active) : undefined,
    documents: functions.reduce((sum, row) => sum + row.documents, 0),
    functions,
  };
}

export function violations(report, previous) {
  const limits = new Map([["needsYou:list", 400], ["inbox:list", 800], ["githubRepos:list", 250]]);
  const prior = new Map(previous?.functions?.map(row => [row.name, row]));
  const alerts = [];
  for (const row of report.functions) {
    if (row.type !== "Query") continue;
    if (row.over500) alerts.push(row.name + " regression: " + row.over500 + " calls over 500 ms, max " + row.maxMs + " ms");
    else if (row.over250) alerts.push(row.name + " warning: " + row.over250 + " calls over 250 ms, max " + row.maxMs + " ms");
    if (row.calls < 5) continue;
    const old = prior.get(row.name);
    const budget = limits.get(row.name) ?? 1000;
    if (row.ms.p95 >= 100) alerts.push(row.name + " p95 " + row.ms.p95 + " ms misses target under 100 ms");
    if (row.reads.p95 > budget) alerts.push(row.name + " p95 " + row.reads.p95 + " documents exceeds " + budget);
    if (old?.calls >= 5) {
      if (row.ms.p95 > old.ms.p95 * 1.25 + 10) alerts.push(row.name + " latency regression from " + old.ms.p95 + " to " + row.ms.p95 + " ms");
      if (row.reads.p95 > old.reads.p95 * 1.25 + 10) alerts.push(row.name + " read regression from " + old.reads.p95 + " to " + row.reads.p95);
    }
  }
  return alerts;
}
