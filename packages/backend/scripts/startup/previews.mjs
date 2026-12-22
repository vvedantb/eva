import { runs } from "./report.mjs";

export async function previewBench(browser, preview, origin, sample) {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await page.goto(origin + "/result");
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize;
  };
  const frames = count => page.evaluate(async ({ count, preview }) => {
    document.body.replaceChildren();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const started = performance.now();
    await new Promise((resolve, reject) => {
      const waiting = new Set();
      const timer = setTimeout(() => reject(new Error("Missing preview paint for " + waiting.size + " of " + count)), 6000);
      const receive = event => {
        if (event.origin !== new URL(preview).origin || event.data?.type !== "eva-preview-paint" || !waiting.delete(event.source)) return;
        if (!waiting.size) {
          clearTimeout(timer);
          removeEventListener("message", receive);
          resolve();
        }
      };
      addEventListener("message", receive);
      for (let n = 0; n < count; n++) {
        const frame = document.createElement("iframe");
        frame.width = 210;
        frame.height = 160;
        frame.src = preview + "?panel=" + n;
        document.body.append(frame);
        waiting.add(frame.contentWindow);
      }
    });
    return performance.now() - started;
  }, { count, preview });
  await frames(4);
  await page.evaluate(() => document.body.replaceChildren());
  const before = await heap();
  for (let i = 0; i <= runs; i++) {
    await cdp.send("Network.clearBrowserCache");
    sample("preview.cold", await frames(1));
    sample("preview.warm", await frames(1));
    sample("preview.parallel", await frames(4));
    const started = performance.now();
    const response = await fetch(new URL("/large.bin", preview));
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!response.ok || bytes.length !== 4194304 || bytes.at(-1) !== 77) throw new Error("Incomplete 4 MiB transfer");
    sample("proxy.largeAsset", performance.now() - started);
  }
  await page.evaluate(() => document.body.replaceChildren());
  sample("preview.heapKiB", Math.max(0, (await heap() - before) / 1024));
  await page.close();
}
