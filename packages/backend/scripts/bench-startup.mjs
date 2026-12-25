import { previewBench } from "./startup/previews.mjs";
import { sandboxBench } from "./startup/sandbox.mjs";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { basename, resolve } from "node:path";
import { benchOptions, report, runs, suiteNames } from "./startup/report.mjs";
import { gzipSync } from "node:zlib";

const dir = fileURLToPath(new URL("./startup/", import.meta.url));
const web = resolve(dir, "../../../../apps/web");
const { suite } = benchOptions(suiteNames);
const data = new Map();
function sample(name, value) {
  if (!Number.isFinite(value) || value < 0) throw new Error("Invalid measurement " + name);
  if (!data.has(name)) data.set(name, []);
  data.get(name).push(value);
}

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

const asset = Array.from({ length: 10000 }, (_, i) => "void " + i + ";").join("\n");
const large = Buffer.alloc(4 * 1024 * 1024, 77);
const bundles = new Map();
let connectedScenario = false;
const server = createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path.startsWith("/live/") && server.listenerCount("fixture")) return server.emit("fixture", req, res);
  if (path === "/large.bin") {
    res.writeHead(200, { "content-type": "application/octet-stream", "content-length": large.length });
    return res.end(large);
  }
  if (path === "/asset.js" || bundles.has(path)) {
    const body = path === "/asset.js" ? asset : bundles.get(path);
    res.writeHead(200, { "content-type": "application/javascript", "content-length": body.length });
    return res.end(body);
  }
  if (path === "/api/action") {
    res.setHeader("content-type", "application/json");
    const respond = () => res.end(JSON.stringify({ status: "success", value: { ready: true, url: "https://fixture.vercel.run/?__eva_grant=fixture" } }));
    if (connectedScenario) return setTimeout(respond, 500);
    return respond();
  }
  res.setHeader("content-type", "text/html");
  if (path === "/result") return res.end("<!doctype html><title>Result</title>");
  if (path === "/preview") {
    return res.end('<!doctype html><html><head><script src="/asset.js"></script></head><body>Live preview</body></html>');
  }
  const entry = path === "/p/session/test" ? "/handoff" : path;
  if (!bundles.has(entry + ".js")) return res.writeHead(404).end();
  res.end('<!doctype html><div id="root"></div><script src="' + entry + '.js"></script>');
});
const port = await listen(server);
const origin = "http://127.0.0.1:" + port;
let proxy, browser;
try {
  const js = execFileSync(process.env.BUN || "bun", [resolve(dir, "proxy.ts"), origin]);
  const reservation = createServer();
  const proxyPort = await listen(reservation);
  await new Promise(done => reservation.close(done));
  const preview = "http://127.0.0.1:" + proxyPort + "/preview";
  const start = performance.now();
  proxy = spawn(process.execPath, ["--input-type=module"], {
    env: { ...process.env, EVA_PREVIEW_PROXY_PORT: String(proxyPort),
      EVA_PREVIEW_TARGET_PORT: String(port), EVA_PROXY_SESSION_SECRET: "ab".repeat(32) },
    stdio: ["pipe", "pipe", "inherit"],
  });
  proxy.stdin.end(js);
  await Promise.race([
    once(proxy.stdout, "data"),
    once(proxy, "exit").then(() => { throw new Error("Proxy failed to start"); }),
  ]);
  sample("proxy.start", performance.now() - start);
  sample("proxy.uploadKiB", gzipSync(js, { level: 3 }).length / 1024);
  const fixture = await build({
    entryPoints: {
      interactions: resolve(dir, "interactions.jsx"),
      app: resolve(dir, "app.jsx"), iframe: resolve(dir, "iframe.js"),
      handoff: resolve(web, "src/previewAuth/main.tsx"), peer: resolve(dir, "peer.js"),
    },
    outdir: dir,
    bundle: true, minify: true, write: false, jsx: "automatic",
    nodePaths: [resolve(web, "node_modules")],
    alias: {
      "@": resolve(web, "src"),
      "@clerk/react": resolve(dir, "auth.jsx"),
      "@clerk/react/errors": resolve(dir, "auth.jsx"),
      "@vvedantb/ui": resolve(dir, "auth.jsx"),
    },
    define: {
      "process.env.NODE_ENV": '"production"',
      "import.meta.env": JSON.stringify({ VITE_CLERK_PUBLISHABLE_KEY: "pk_test_fixture", VITE_CONVEX_URL: origin }),
    },
  });
  for (const file of fixture.outputFiles) bundles.set("/" + basename(file.path), file.contents);
  browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  await page.addInitScript(() => {
    if (location.pathname !== "/p/session/test") return;
    sessionStorage.removeItem("handoff");
    window.addEventListener("pagehide", () => {
      sessionStorage.setItem("handoff", JSON.stringify({
        origin: performance.timeOrigin,
        auth: performance.getEntriesByName("eva-preview-authenticated")[0]?.startTime,
        grant: performance.getEntriesByName("eva-preview-handoff")[0]?.duration,
        standalone: performance.getEntriesByName("eva-preview-handoff-standalone")[0]?.duration,
        connected: performance.getEntriesByName("eva-preview-handoff-connected")[0]?.duration,
      }));
    }, { once: true });
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => errors.push(error.message.slice(0, 250)));
  await page.addInitScript(() => localStorage.setItem("eva:signed-in-hint", "1"));
  const traffic = { reads: 0, bytes: 0 };
  await page.routeWebSocket("**/sync", socket => {
    let querySet = 0;
    let identity = 0;
    socket.onMessage(raw => {
      const message = JSON.parse(raw);
      if (message.type === "ModifyQuerySet") {
        const additions = message.modifications.filter(change => change.type === "Add");
        const result = JSON.stringify({
          type: "Transition",
          startVersion: { querySet, identity, ts: "AAAAAAAAAAA=" },
          endVersion: { querySet: message.newVersion, identity, ts: "AAAAAAAAAAA=" },
          modifications: additions.map(({ queryId }) => ({ type: "QueryUpdated", queryId, value: 100, logLines: [], journal: null })),
        });
        traffic.reads += additions.length;
        traffic.bytes += Buffer.byteLength(raw) + Buffer.byteLength(result);
        querySet = message.newVersion;
        socket.send(result);
        return;
      }
      if (message.type !== "Authenticate") return;
      identity = message.baseVersion + 1;
      const version = current => ({ querySet, identity: current, ts: "AAAAAAAAAAA=" });
      socket.send(JSON.stringify({ type: "Transition", startVersion: version(message.baseVersion),
        endVersion: version(message.baseVersion + 1), modifications: [] }));
    });
  });
  await page.route("https://fixture.vercel.run/**", async route => {
    await route.fulfill({ status: 302, headers: { location: preview } });
  });
  async function timings(last, names) {
    await page.waitForFunction(name => performance.getEntriesByName(name).length > 0, last);
    const values = await page.evaluate(keys => keys.map(name => {
      const e = performance.getEntriesByName(name)[0];
      return e?.entryType === "mark" ? e.startTime : e?.duration;
    }), names);
    names.forEach((name, index) => sample(name, values[index]));
  }

  async function measureStartup() {
    for (let i = 0; i <= runs; i++) {
      await page.goto(origin + "/app");
      await timings("eva-shell-frame", ["eva-clerk-ready", "eva-convex-connected", "eva-convex-ready", "eva-shell-frame"]);
      sample("route.navigation", await page.evaluate(() => window.navigateNext()));
      for (const name of ["repository", "project", "session", "inbox", "pull"])
        sample("route." + name, await page.evaluate(key => window.navigateNext(key), name));
      await page.goto(origin + "/iframe?" + preview);
      await timings("eva-preview-refresh-to-paint", ["eva-preview-open-to-paint", "eva-preview-refresh-to-paint"]);
    }
  }

  async function measureHandoff() {
    for (const mode of ["standalone", "connected"]) {
      if (mode === "connected") {
        connectedScenario = true;
        const peer = await context.newPage();
        await peer.goto(origin + "/peer");
        await page.bringToFront();
      }
      for (let i = 0; i <= runs; i++) {
        await page.goto(origin + "/p/session/test?port=3000&path=/preview", { waitUntil: "commit" });
        await page.waitForURL(preview);
        await timings("eva-preview-navigation-to-paint", mode === "standalone" ? ["eva-preview-navigation-to-paint"] : []);
        const navigation = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0];
          return {
            paint: performance.timeOrigin + performance.getEntriesByName("first-contentful-paint")[0].startTime,
            ...Object.fromEntries(nav.serverTiming.map(entry => [entry.name, entry.duration])),
          };
        });
        await page.goto(origin + "/result");
        const handoff = await page.evaluate(() => JSON.parse(sessionStorage.getItem("handoff")));
        sample(mode + ".handoff", handoff?.[mode]);
        sample(mode + ".linkToPaint", navigation.paint - handoff?.origin);
        if (mode === "connected") continue;
        sample("preview.auth", handoff.auth);
        sample("preview.grant", handoff.grant);
        sample("proxy.beforeUpstream", navigation["eva-proxy"]);
        sample("proxy.upstreamHeaders", navigation["eva-upstream"]);
      }
    }
    for (let i = 0; i <= runs; i++) {
      const started = performance.now();
      const response = await fetch(new URL("/asset.js", preview), {
        headers: { "sec-fetch-dest": "script", "accept-encoding": "br" },
      });
      const content = await response.text();
      if (response.headers.get("content-encoding") !== "br" || !content.startsWith(asset))
        throw new Error("Proxy did not serve the Brotli fixture");
      sample("proxy.assetRoundTrip", performance.now() - started);
    }
  }

  async function measurePreviews() {
    await previewBench(browser, preview, origin, sample);
    await sandboxBench(server, preview, browser, sample);
  }

  async function measureInteractions() {
    await page.goto(origin + "/interactions");
    const cdp = await context.newCDPSession(page);
    const heap = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return (await cdp.send("Runtime.getHeapUsage")).usedSize;
    };
    for (const device of ["desktop", "mobile"]) {
      if (device === "mobile") {
        await page.setViewportSize({ width: 390, height: 844 });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false, latency: 100, downloadThroughput: 200000, uploadThroughput: 100000,
        });
        await page.goto(origin + "/interactions");
      }
      for (let i = 0; i <= runs; i++) {
        const previous = { ...traffic };
        const result = await page.evaluate(i => window.interact(i), i);
        for (const [key, value] of Object.entries(result)) sample(device + "." + key, value);
        sample(device + ".reads", traffic.reads - previous.reads);
        sample(device + ".bytes", traffic.bytes - previous.bytes);
      }
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    await page.evaluate(() => window.cycle(3));
    const before = await heap();
    await page.evaluate(() => window.cycle(50));
    sample("heapGrowthKiB", Math.max(0, (await heap() - before) / 1024));
    const seconds = Number(process.env.EVA_STREAM_SECONDS ?? 5);
    if (!Number.isFinite(seconds) || seconds < 1) throw new Error("Invalid stream duration");
    await page.evaluate(() => window.streamFor(10));
    const streamingHeap = await heap();
    const streaming = performance.now();
    let frames = 0;
    while (performance.now() - streaming < seconds * 1000) {
      await page.evaluate(() => window.streamFor(60));
      frames += 60;
    }
    const elapsed = performance.now() - streaming;
    sample("stream.frame", elapsed / frames);
    sample("stream.heapKiB", Math.max(0, (await heap() - streamingHeap) / 1024));
  }

  const measures = {
    startup: measureStartup, handoff: measureHandoff,
    previews: measurePreviews, interactions: measureInteractions,
  };
  for (const measure of suite ? [measures[suite]] : Object.values(measures)) await measure();
  if (errors.length) throw new Error(errors[0]);
  report(data, browser.version());
} finally {
  await browser?.close();
  proxy?.kill();
  server.close();
}
