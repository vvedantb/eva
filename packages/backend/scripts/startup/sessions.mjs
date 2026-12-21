import { createHash } from "node:crypto";
import { chromium } from "playwright-core";

function fingerprintQuery(change) {
  return createHash("sha256").update(JSON.stringify([change.udfPath, change.args])).digest("hex");
}

const origin = new URL(process.env.EVA_BENCH_ORIGIN ?? "https://eva.carepulse.co.uk").origin;
const paths = (process.env.EVA_SESSION_PATHS ?? "").split(",").filter(Boolean);
if (paths.some(path => !/^\/[^/]+\/[^/]+\/sessions\/[^/]+/.test(path) || new URL(path, origin).origin !== origin)) {
  throw new Error("Expected same-origin session paths");
}
const storageState = process.env.EVA_BENCH_STORAGE;
if (storageState && !paths.length) throw new Error("Provide EVA_SESSION_PATHS when using a saved login");
const browser = await chromium.launch({
  headless: Boolean(storageState),
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }),
});
try {
  const page = await browser.newPage({ storageState });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const subscriptions = new Set();
  const commits = new Set();
  let updates = 0;
  let linkedUpdates = 0;
  let acknowledgements = 0;
  let resubscribes = 0;
  const removed = new Set();
  const names = new Map();
  cdp.on("Network.webSocketFrameReceived", ({ requestId, response }) => {
    if (!sockets.has(requestId) || response.opcode !== 1) return;
    const data = JSON.parse(response.payloadData);
    if (data.type === "MutationResponse" && data.success) {
      acknowledgements++;
      commits.add(requestId + "/" + data.ts);
    }
    if (data.type !== "Transition") return;
    const changed = data.modifications.filter(change => change.type === "QueryUpdated").length;
    updates += changed;
    if (commits.delete(requestId + "/" + data.endVersion.ts)) linkedUpdates += changed;
  });
  const sockets = new Set();
  cdp.on("Network.webSocketCreated", ({ requestId, url }) => {
    if (new URL(url).pathname.endsWith("/sync")) sockets.add(requestId);
  });
  cdp.on("Network.webSocketClosed", ({ requestId }) => {
    sockets.delete(requestId);
    for (const key of subscriptions) if (key.startsWith(requestId + "/")) subscriptions.delete(key);
  });
  cdp.on("Network.webSocketFrameSent", ({ requestId, response }) => {
    if (!sockets.has(requestId) || response.opcode !== 1) return;
    const data = JSON.parse(response.payloadData);
    if (data.type !== "ModifyQuerySet") return;
    for (const change of data.modifications) {
      const key = requestId + "/" + change.queryId;
      if (change.type === "Add") {
        const fingerprint = fingerprintQuery(change);
        if (removed.delete(fingerprint)) resubscribes++;
        names.set(key, fingerprint);
        subscriptions.add(key);
      }
      if (change.type === "Remove") {
        if (names.has(key)) removed.add(names.get(key));
        names.delete(key);
        subscriptions.delete(key);
      }
    }
  });
  if (!storageState) console.log("Sign into the isolated browser and open a session chat.");
  await page.goto(origin + (paths[0] ?? "/home"), { waitUntil: "domcontentloaded" });
  const chat = page.locator('[data-chat-ready="true"]:visible').first();
  await chat.waitFor({ timeout: storageState ? 30000 : 180000 });
  if (!paths.length) {
    const url = new URL(page.url());
    if (url.origin !== origin || !url.pathname.includes("/sessions/")) throw new Error("Expected an Eva session");
    paths.push(url.pathname + url.search);
  }
  const start = await page.evaluate(() => performance.timeOrigin);
  async function visit(path) {
    await page.evaluate(to => window.__TSR_ROUTER__.navigate({ to, replace: true }), path);
    await page.waitForURL(url => url.origin === origin && url.pathname === new URL(path, origin).pathname);
    await chat.waitFor({ state: path === "/home" ? "hidden" : "visible" });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }
  async function measure() {
    await new Promise(resolve => setTimeout(resolve, 3000));
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    return { bytes: usedSize, subscriptions: subscriptions.size };
  }
  await visit("/home");
  async function cycle(i) {
    await visit(paths[i % paths.length]);
    await visit("/home");
  }
  for (let i = 0; i < Math.max(3, paths.length); i++) await cycle(i);
  const before = await measure();
  if (!sockets.size || !before.subscriptions) throw new Error("No live Convex subscriptions observed");
  for (let i = 0; i < 50; i++) await cycle(i);
  const after = await measure();
  if (!sockets.size || !after.subscriptions || await page.evaluate(() => performance.timeOrigin) !== start)
    throw new Error("Disconnected or reloaded during session cycles");
  const heapGrowthMiB = (after.bytes - before.bytes) / 1048576;
  const subscriptionGrowth = after.subscriptions - before.subscriptions;
  console.log(JSON.stringify({ cycles: 50, before, after, heapGrowthMiB, subscriptionGrowth, updates, linkedUpdates, acknowledgements, resubscribes }));
  if (heapGrowthMiB > 8 || subscriptionGrowth > 2) process.exitCode = 1;
} finally {
  await browser.close();
}
