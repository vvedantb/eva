import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "../../../../apps/web/bench-vite.mjs";
import { setTimeout as wait } from "node:timers/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runs } from "./report.mjs";

export async function sandboxBench(server, preview, browser, sample) {
  const root = await mkdtemp(join(tmpdir(), "eva-bench-"));
  const html = '<!doctype html><html><head></head><body><script type="module" src="/entry.js"></script></body></html>';
  const file = join(root, "value.js");
  const source = value => "export default " + value + ";";
  let vite;
  try {
    await writeFile(join(root, "index.html"), html);
    await writeFile(file, source(-1));
    const modules = Array.from({ length: 150 }, (_, i) => "chunk" + i + ".js");
    await Promise.all(modules.map((path, i) => writeFile(join(root, path), source(i))));
    await writeFile(join(root, "graph.js"), modules.map(path => 'import "./' + path + '";').join("\n"));
    await writeFile(join(root, "entry.js"), [
      'import value from "./value.js";',
      'const show = x => document.body.textContent = "revision " + x;',
      'show(value);',
      'if (import.meta.hot) import.meta.hot.accept("./value.js", m => show(m.default));',
    ].join("\n"));
    const started = performance.now();
    vite = await createServer({
      configFile: false, envFile: false, root, base: "/live/", logLevel: "error",
      server: { middlewareMode: true, hmr: { server }, watch: { usePolling: process.platform === "win32", interval: 25 } },
      optimizeDeps: { noDiscovery: true },
    });
    const handler = (req, res) => {
      if (req.url.startsWith("/live/")) vite.middlewares(req, res);
    };
    server.on("fixture", handler);
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const connected = page.waitForEvent("console", msg => msg.text().includes("[vite] connected"));
    page.on("pageerror", error => console.error(error.message));
    await page.goto(new URL("/live/", preview).href);
    await page.getByText("revision -1").waitFor();
    sample("devServer.firstRender", performance.now() - started);

    await connected;
    const first = await page.evaluate(() => performance.timeOrigin);
    for (let i = 0; i <= runs; i++) {
      if (i > 0) await wait(100);
      const edit = performance.now();
      await writeFile(file, source(i));
      await page.waitForFunction(value => document.body.textContent === "revision " + value, i)
        .catch(error => { throw new Error("Missed hot update " + i, { cause: error }); });
      sample("devServer.hotReload", performance.now() - edit);
    }
    await page.evaluate(path => import(path), "/live/graph.js");
    const loaded = await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("/live/chunk")).length);
    if (loaded < modules.length) throw new Error("Vite graph did not load");
    for (let i = 0; i <= runs; i++) {
      await wait(100);
      const edit = performance.now();
      const revision = runs + i + 1;
      await writeFile(file, 'import "./graph.js";\n' + source(revision));
      await page.waitForFunction(value => document.body.textContent === "revision " + value, revision);
      sample("devServer.graphReload", performance.now() - edit);
    }
    if (await page.evaluate(() => performance.timeOrigin) !== first) throw new Error("HMR reloaded the page");
    await page.close();
    server.removeListener("fixture", handler);
  } finally {
    await vite?.close();
    await rm(root, { recursive: true, force: true });
  }
}
