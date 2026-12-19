import { chromium } from "playwright-core";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { minutes: { type: "string", default: "480" } } });
const duration = Number(values.minutes) * 60000;
if (!Number.isFinite(duration) || duration < 10000) throw new Error("Invalid duration");
const storageState = process.env.EVA_BENCH_STORAGE;
if (!storageState) throw new Error("This read-only test requires a signed-in test account via EVA_BENCH_STORAGE");
const url = new URL("/home", process.env.EVA_BENCH_ORIGIN ?? "https://eva.carepulse.co.uk");
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
try {
  const context = await browser.newContext({ storageState });
  await context.addInitScript(() => {
    const active = new Set();
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(...args) {
        super(...args);
        if (!new URL(this.url).pathname.endsWith("/sync")) return;
        active.add(this);
        this.addEventListener("close", () => active.delete(this));
        this.addEventListener("message", ({ data }) => {
          if (typeof data === "string" && data.includes("QueryUpdated")) window.received = true;
        });
      }
    };
    window.disconnect = () => {
      window.received = false;
      for (const socket of active) socket.close();
    };
  });
  async function open() {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Performance.enable");
    let bytes = 0;
    cdp.on("Network.loadingFinished", e => { bytes += e.encodedDataLength; });
    for (const type of ["Network.webSocketFrameSent", "Network.webSocketFrameReceived"]) {
      cdp.on(type, e => { bytes += Buffer.byteLength(e.response.payloadData); });
    }
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.received, null, { polling: 100, timeout: 30000 });
    if (new URL(page.url()).pathname !== "/home") throw new Error("Expected authenticated Home");
    return { page, cdp, snapshot: async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      const { metrics } = await cdp.send("Performance.getMetrics");
      const cpu = metrics.find(m => m.name === "TaskDuration")?.value;
      if (!Number.isFinite(cpu)) throw new Error("Missing browser task duration");
      return { bytes, cpu, heap: (await cdp.send("Runtime.getHeapUsage")).usedSize };
    } };
  }
  const tabs = await Promise.all(Array.from({ length: 10 }, open));
  const { page, cdp } = tabs[0];
  await context.setOffline(true);
  await page.evaluate(() => window.disconnect());
  await wait(1500);
  const reconnect = performance.now();
  await context.setOffline(false);
  await page.waitForFunction(() => window.received, null, { polling: 50, timeout: 30000 });
  console.log("Reconnect ms", performance.now() - reconnect);
  await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
  await wait(3000);
  const resume = performance.now();
  await cdp.send("Page.setWebLifecycleState", { state: "active" });
  await page.bringToFront();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  console.log("Resume to frame ms", performance.now() - resume);
  await wait(3000);
  const snapshot = () => Promise.all(tabs.map(tab => tab.snapshot()));
  const before = await snapshot();
  const start = performance.now();
  while (performance.now() - start < duration) {
    await wait(Math.min(300000, Math.max(0, duration - (performance.now() - start))));
    const after = await snapshot();
    const minutes = (performance.now() - start) / 60000;
    const reports = after.map((value, i) => ({
      tab: i, kbMin: (value.bytes - before[i].bytes) / 1024 / minutes,
      cpuPct: (value.cpu - before[i].cpu) / (minutes * 60) * 100,
      heapMiBHour: (value.heap - before[i].heap) * 60 / minutes / 1048576,
    }));
    console.log(JSON.stringify({ minutes, reports }));
    if (minutes >= 5 && reports.some(row => row.kbMin > 5)) process.exitCode = 1;
    if (minutes >= 60 && reports.some(row => row.heapMiBHour > 10)) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
